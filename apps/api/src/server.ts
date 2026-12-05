import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { Redis } from 'ioredis';
import { connectDB } from './config/database';
import { loadEnv } from './config/env';
import { logger } from './config/logger';
import { createApp } from './app';
import { overpassLookup } from './modules/site/osm';
import { receiveCsr } from './modules/gateway/claim';
import { signerFromFiles } from './modules/gateway/signer';
import { explainDepsFromEnv } from './modules/recommendations/serverLlm';
import { SiteEventHub } from './lib/siteEvents';
import { createJobClient } from './lib/jobs';
import { createObjectStore, objectStoreConfigFromEnv } from '@ecomanage/db';
import { createGatewayLink } from './lib/gatewayLink';
import { syncPendingGatewayConfigs } from './modules/site/settings';

dotenv.config();

let env;
try {
  env = loadEnv();
} catch (err) {
  logger.fatal((err as Error).message);
  process.exit(1);
}

const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { lazyConnect: false, maxRetriesPerRequest: 3 }) : undefined;
redis?.on('error', (err) => logger.error({ err: err.message }, 'redis error'));
if (!redis) logger.warn('REDIS_URL not set: rate limits are per-process');

connectDB();

process.on('unhandledRejection', (err: unknown) => {
  const error = err instanceof Error ? err : new Error(String(err));
  logger.error({ err: { message: error.message, stack: error.stack } }, 'unhandled rejection');
});

// Live events from ingest, forwarded to SSE clients (needs Redis).
const hub = redis ? new SiteEventHub(redis) : undefined;

// Statements and utility bills are handled by the worker (needs Redis).
const jobs = env.REDIS_URL ? createJobClient(env.REDIS_URL) : undefined;

// Gateway config (battery floor) over MQTT; anything that couldn't be sent goes out on connect.
const gateway = env.MQTT_URL ? createGatewayLink(env.MQTT_URL, env.MQTT_CERT_DIR) : undefined;
gateway?.onConnect(() => {
  syncPendingGatewayConfigs(gateway)
    .then((n) => n && logger.info({ sites: n }, 'sent pending gateway config'))
    .catch((err: Error) => logger.error({ err: err.message }, 'gateway config sync failed'));
});

// 3D model uploads (P5-02) go to S3-compatible storage when it is configured.
const storeConfig = objectStoreConfigFromEnv();
const objects = storeConfig ? createObjectStore(storeConfig) : undefined;

// Building outlines for the generated site model (P5-03).
const osm = env.OVERPASS_URL ? overpassLookup(env.OVERPASS_URL) : undefined;

// Claiming gateways (P5-04): certificates are signed with the broker's CA and sent back over
// the bootstrap connection.
const signer = signerFromFiles(`${env.MQTT_CERT_DIR}/ca.crt`, env.MQTT_CA_KEY ?? `${env.MQTT_CERT_DIR}/ca.key`);
if (gateway && !signer) logger.warn('No CA key: gateways can be claimed but not certified until it is available');
gateway?.onClaimRequest?.((serial, payload) => {
  receiveCsr({ gateway, signer, logger }, serial, payload).catch((err: Error) => logger.error({ err: err.message, serial }, 'certificate request failed'));
});

// Explanations of recommendations (P5-05): the server's default model, and sites' own keys.
const { deps: explain, problem: llmProblem } = explainDepsFromEnv(env);
if (llmProblem) logger.warn(`Explanations: no server default model (${llmProblem})`);
if (!explain.secrets) logger.warn('SECRETS_KEY not set: sites can’t plug in their own language model');

const app = createApp({ env, redis, hub, jobs, objects, gateway, osm, signer, explain });

const server = app.listen(env.PORT, () => {
  logger.info(`Server running at http://localhost:${env.PORT}`);
});

// `docker stop` sends SIGTERM, Ctrl+C SIGINT. New connections are refused at once; live streams
// (SSE) never end on their own, so they aren't waited for: they close when the process exits,
// after the queues, the broker, Redis and MongoDB have been let go.
let stopping = false;
const shutdown = (signal: NodeJS.Signals) => {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'shutting down');
  server.close();
  server.closeIdleConnections();
  void Promise.allSettled([hub?.close(), jobs?.close(), gateway?.close()])
    .then(() => {
      redis?.disconnect();
      return mongoose.disconnect();
    })
    .finally(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export default app;

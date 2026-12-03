import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { IUser } from '../modules/auth/model';

export interface TokenPayload {
  sub: string;
  iat?: number;
  exp?: number;
}

// Tokens are only ever signed here, with HMAC-SHA256; verification accepts nothing else.
const ALGORITHM = 'HS256';

export const generateAccessToken = (user: IUser): string => {
  const payload: TokenPayload = {
    sub: String(user._id),
  };
  return jwt.sign(payload, process.env.JWT_SECRET as string, { expiresIn: '1d', algorithm: ALGORITHM });
};

export const generateRefreshToken = (user: IUser): string => {
  const payload: TokenPayload = {
    sub: String(user._id),
  };
  // A unique id, so a rotation within the same second still yields a new token (and the old
  // one stops working).
  return jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET as string, { expiresIn: '30d', algorithm: ALGORITHM, jwtid: randomUUID() });
};

export const verifyAccessToken = (token: string): TokenPayload => {
  return jwt.verify(token, process.env.JWT_SECRET as string, { algorithms: [ALGORITHM] }) as TokenPayload;
};

export const verifyRefreshToken = (token: string): TokenPayload => {
  return jwt.verify(token, process.env.REFRESH_TOKEN_SECRET as string, { algorithms: [ALGORITHM] }) as TokenPayload;
};

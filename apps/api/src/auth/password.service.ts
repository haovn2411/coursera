import { Injectable } from '@nestjs/common';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(scryptCallback);
@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const key = (await scrypt(password, salt, 64)) as Buffer;
    return `scrypt:${salt}:${key.toString('hex')}`;
  }
  async verify(password: string, encoded: string): Promise<boolean> {
    const [algorithm, salt, digest] = encoded.split(':');
    if (algorithm !== 'scrypt' || !salt || !digest || !/^[a-f0-9]{128}$/.test(digest)) return false;
    const actual = (await scrypt(password, salt, 64)) as Buffer;
    return timingSafeEqual(Buffer.from(digest, 'hex'), actual);
  }
}

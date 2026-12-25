import { randomBytes, randomInt } from 'node:crypto';

export const newToken = () => randomBytes(24).toString('base64url');
export const newPlayerId = () => `u_${randomBytes(6).toString('hex')}`;
export const newBotId = () => `bot_${randomBytes(4).toString('hex')}`;
export const newGameId = () => `g_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRoomCode(taken: (code: string) => boolean): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!taken(code)) return code;
  }
}

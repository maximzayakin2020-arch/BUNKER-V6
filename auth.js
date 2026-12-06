'use strict';
const { randomBytes, createHash, timingSafeEqual } = require('node:crypto');

const digest = token => createHash('sha256').update(token, 'utf8').digest('hex');

function issueSession() {
  const token = randomBytes(32).toString('hex');
  return { id: randomBytes(16).toString('hex'), token, tokenHash: digest(token) };
}

function authenticate(room, token) {
  if (!room || !Array.isArray(room.members) || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const candidate = Buffer.from(digest(token), 'hex');
  return room.members.find(member => {
    if (typeof member.tokenHash !== 'string' || !/^[a-f0-9]{64}$/.test(member.tokenHash)) return false;
    return timingSafeEqual(candidate, Buffer.from(member.tokenHash, 'hex'));
  }) || null;
}

function publicMember(member) {
  return { id: member.id, name: member.name, human: member.human };
}

module.exports = { issueSession, authenticate, publicMember };

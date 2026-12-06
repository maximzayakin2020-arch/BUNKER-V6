'use strict';

const { randomBytes } = require('node:crypto');
const { issueSession, authenticate, publicMember } = require('./auth');

class RoomError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function createRoomStore(engine, { ttl = 86400000, maxRooms = 200, now = Date.now } = {}) {
  const rooms = new Map();
  const limits = { solo: [1, 1], coop: [2, 2], live: [2, 10] };
  const fail = (status, message) => { throw new RoomError(status, message); };
  function get(code) {
    const room = rooms.get(String(code || '').trim().toUpperCase());
    if (!room || now() - room.updatedAt >= ttl) {
      if (room) rooms.delete(room.code);
      fail(404, 'Комната не найдена или истекла');
    }
    return room;
  }
  function requireMember(room, token) {
    const member = authenticate(room, token);
    if (!member) fail(401, 'Недействительный токен');
    return member;
  }
  function touch(room) { room.updatedAt = now(); }
  function snapshot(room, member) {
    return {
      code: room.code,
      self: member.id,
      hostId: room.members[0].id,
      members: room.members.map(publicMember),
      config: { ...room.config },
      revision: room.revision,
      game: room.game ? engine.view(room.game, member.id) : null
    };
  }
  function add(room, input) {
    const name = engine.nickname(input.name);
    if (!name) fail(400, 'Введите имя');
    const key = name.normalize('NFKC').toLocaleLowerCase('ru');
    if (room.members.some(m => m.name.normalize('NFKC').toLocaleLowerCase('ru') === key)) {
      fail(409, 'Имя уже занято');
    }
    const { id, token, tokenHash } = issueSession();
    const member = { id, name, human: true, xp: 0, tokenHash };
    room.members.push(member);
    room.revision++;
    touch(room);
    return { room: snapshot(room, member), token };
  }
  function cleanup() {
    for (const [code, room] of rooms) {
      if (now() - room.updatedAt >= ttl) rooms.delete(code);
    }
  }
  function create(input = {}) {
    cleanup();
    if (rooms.size >= maxRooms) fail(503, 'Сервер заполнен');
    const mode = input.mode || 'live';
    if (!Object.hasOwn(limits, mode)) fail(400, 'Неизвестный режим');
    const catalog = input.catalog || 'all';
    if (typeof catalog !== 'string' || catalog.length > 80) fail(400, 'Некорректный каталог');
    let code;
    do { code = randomBytes(4).toString('hex').toUpperCase(); } while (rooms.has(code));
    const room = { code, members: [], config: { mode, catalog, minutes: [15,30,45,60,90,120,180].includes(input.minutes) ? input.minutes : 30, count: Number.isInteger(input.count) ? Math.max(4,Math.min(10,input.count)) : 8 }, game: null, revision: 0, updatedAt: now() };
    const result = add(room, input);
    rooms.set(code, room);
    return result;
  }
  function join(input = {}) {
    const room = get(input.code);
    if (room.game) fail(409, 'Игра уже началась');
    if (room.members.length >= limits[room.config.mode][1]) fail(409, 'Комната заполнена');
    return add(room, input);
  }
  function start(input = {}) {
    const room = get(input.code);
    const member = requireMember(room, input.token);
    if (member.id !== room.members[0].id) fail(403, 'Только ведущий может начать игру');
    if (room.game) fail(409, 'Игра уже началась');
    if (room.members.length < limits[room.config.mode][0]) fail(409, 'Недостаточно игроков');
    room.game = engine.newGame({ ...room.config }, room.members.map(({ id, name, human }) => ({ id, name, human })));
    room.revision++;
    touch(room);
    return { ok: true, room: snapshot(room, member) };
  }
  function state(input = {}) {
    const room = get(input.code);
    const member = requireMember(room, input.token);
    if (room.game) { engine.tick(room.game); room.revision++; }
    touch(room);
    return { room: snapshot(room, member) };
  }
  function move(input = {}) {
    const room = get(input.code);
    const member = requireMember(room, input.token);
    if (!room.game) fail(409, 'Игра не началась');
    if (!input.action || typeof input.action !== 'object' || Array.isArray(input.action) || typeof input.action.type !== 'string') fail(400, 'Некорректное действие');
    engine.tick(room.game);
    try { engine.move(room.game, member.id, input.action); } catch (e) { fail(400, e.message); }
    room.revision++;
    touch(room);
    return { ok: true, room: snapshot(room, member) };
  }
  function leave(input = {}) {
    const room = get(input.code);
    const member = requireMember(room, input.token);
    if (room.game) fail(409, 'Выход из начатой партии пока не поддерживается');
    room.members = room.members.filter(m => m.id !== member.id);
    if (!room.members.length) rooms.delete(room.code);
    else { room.revision++; touch(room); }
    return { ok: true };
  }
  return { create, join, start, state, move, leave, cleanup };
}

module.exports = { createRoomStore, RoomError };

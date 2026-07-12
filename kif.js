(function () {
  'use strict';

  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const SHARE_BASE_URL = 'https://hiyoch.github.io/kifshare/kif.html';
  const RANKS = 'abcdefghi';
  const JP_RANKS = ['','一','二','三','四','五','六','七','八','九'];
  const JP_FILES = ['','１','２','３','４','５','６','７','８','９'];
  const PIECE_JA = {
    P: '歩', L: '香', N: '桂', S: '銀', G: '金', B: '角', R: '飛', K: '玉',
    '+P': 'と', '+L': '杏', '+N': '圭', '+S': '全', '+B': '馬', '+R': '龍'
  };
  const PIECE_IMAGE_KINDS = {
    P: 'pawn', L: 'lance', N: 'knight', S: 'silver', G: 'gold', B: 'bishop', R: 'rook', K: 'king2',
    '+P': 'prom_pawn', '+L': 'prom_lance', '+N': 'prom_knight', '+S': 'prom_silver', '+B': 'horse', '+R': 'dragon'
  };
  const HAND_ORDER = ['R', 'B', 'G', 'S', 'N', 'L', 'P'];
  const PROMOTABLE = new Set(['P', 'L', 'N', 'S', 'B', 'R']);
  const MOVE_END_WORDS = ['投了', '中断', '千日手', '持将棋', '反則勝ち', '反則負け', '入玉勝ち', '詰み', '切れ負け'];
  const HANDICAPS = Object.freeze({
    HIRATE: { id: 'HIRATE', label: '平手', removed: [], firstSide: 'b' },
    KY: { id: 'KY', label: '香落ち', removed: [[1, 1]], firstSide: 'w' },
    KA: { id: 'KA', label: '角落ち', removed: [[2, 2]], firstSide: 'w' },
    HI: { id: 'HI', label: '飛車落ち', removed: [[8, 2]], firstSide: 'w' },
    HIKY: { id: 'HIKY', label: '飛香落ち', removed: [[8, 2], [1, 1]], firstSide: 'w' },
    '2': { id: '2', label: '二枚落ち', removed: [[8, 2], [2, 2]], firstSide: 'w' },
    '4': { id: '4', label: '四枚落ち', removed: [[8, 2], [2, 2], [1, 1], [9, 1]], firstSide: 'w' },
    '6': { id: '6', label: '六枚落ち', removed: [[8, 2], [2, 2], [1, 1], [9, 1], [2, 1], [8, 1]], firstSide: 'w' }
  });
  const HANDICAP_BY_KIF_NAME = new Map(
    Object.values(HANDICAPS).map(handicap => [handicap.label, handicap.id])
  );
  HANDICAP_BY_KIF_NAME.set('飛車香落ち', 'HIKY');

  function coordKey(x, y) { return x + ',' + y; }
  function clonePiece(p) { return p ? { side: p.side, type: p.type } : null; }
  function cloneState(s) {
    const b = new Map();
    for (const [k, v] of s.board.entries()) b.set(k, clonePiece(v));
    return {
      board: b,
      side: s.side,
      hands: {
        b: { ...s.hands.b },
        w: { ...s.hands.w }
      }
    };
  }
  function emptyHands() {
    return { R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0 };
  }
  function handicapDefinition(handicap = 'HIRATE') {
    const definition = HANDICAPS[handicap];
    if (!definition) throw new Error('未対応の手合割です: ' + handicap);
    return definition;
  }
  function initialState(handicap = 'HIRATE') {
    const definition = handicapDefinition(handicap);
    const s = { board: new Map(), side: definition.firstSide, hands: { b: emptyHands(), w: emptyHands() } };
    const set = (x, y, side, type) => s.board.set(coordKey(x, y), { side, type });
    const back = ['L','N','S','G','K','G','S','N','L'];
    for (let i = 0; i < 9; i++) {
      const x = 9 - i;
      set(x, 1, 'w', back[i]);
      set(x, 9, 'b', back[i]);
    }
    set(8, 2, 'w', 'R'); set(2, 2, 'w', 'B');
    set(8, 8, 'b', 'B'); set(2, 8, 'b', 'R');
    for (let x = 1; x <= 9; x++) {
      set(x, 3, 'w', 'P');
      set(x, 7, 'b', 'P');
    }
    for (const [x, y] of definition.removed) s.board.delete(coordKey(x, y));
    return s;
  }
  function inBoard(x, y) { return x >= 1 && x <= 9 && y >= 1 && y <= 9; }
  function sideName(side) { return side === 'b' ? '先手' : '後手'; }
  function otherSide(side) { return side === 'b' ? 'w' : 'b'; }
  function unpromote(type) { return type && type[0] === '+' ? type.slice(1) : type; }
  function isPromoted(type) { return type && type[0] === '+'; }
  function canPromoteType(type) { return PROMOTABLE.has(type); }
  function promotionZone(side, y) { return side === 'b' ? y <= 3 : y >= 7; }
  function lastRank(side) { return side === 'b' ? 1 : 9; }
  function secondLastRank(side) { return side === 'b' ? 2 : 8; }
  function rankToChar(y) { return RANKS[y - 1]; }
  function charToRank(c) { return RANKS.indexOf(c) + 1; }
  function squareToUsi(x, y) { return String(x) + rankToChar(y); }
  function usiToSquare(sq) { return { x: Number(sq[0]), y: charToRank(sq[1]) }; }
  function squareToJP(x, y) { return JP_FILES[x] + JP_RANKS[y]; }

  function pushStepMoves(out, s, x, y, dirs) {
    const piece = s.board.get(coordKey(x, y));
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (!inBoard(nx, ny)) continue;
      const dst = s.board.get(coordKey(nx, ny));
      if (!dst || dst.side !== piece.side) out.push({ from: { x, y }, to: { x: nx, y: ny }, promote: false });
    }
  }

  function pushSlideMoves(out, s, x, y, dirs) {
    const piece = s.board.get(coordKey(x, y));
    for (const [dx, dy] of dirs) {
      let nx = x + dx, ny = y + dy;
      while (inBoard(nx, ny)) {
        const dst = s.board.get(coordKey(nx, ny));
        if (!dst) {
          out.push({ from: { x, y }, to: { x: nx, y: ny }, promote: false });
        } else {
          if (dst.side !== piece.side) out.push({ from: { x, y }, to: { x: nx, y: ny }, promote: false });
          break;
        }
        nx += dx; ny += dy;
      }
    }
  }

  function addPromotionVariants(out, s, raw) {
    const p = s.board.get(coordKey(raw.from.x, raw.from.y));
    const base = p.type;
    if (!canPromoteType(base)) {
      out.push(raw);
      return;
    }
    const entersOrLeaves = promotionZone(p.side, raw.from.y) || promotionZone(p.side, raw.to.y);
    const toY = raw.to.y;
    const forced = (base === 'P' || base === 'L') ? toY === lastRank(p.side)
      : base === 'N' ? (p.side === 'b' ? toY <= 2 : toY >= 8)
      : false;
    if (forced) {
      out.push({ ...raw, promote: true });
    } else if (entersOrLeaves) {
      out.push({ ...raw, promote: false });
      out.push({ ...raw, promote: true });
    } else {
      out.push(raw);
    }
  }

  function pseudoBoardMovesForPiece(s, x, y) {
    const p = s.board.get(coordKey(x, y));
    if (!p) return [];
    const side = p.side;
    const f = side === 'b' ? -1 : 1;
    const type = p.type;
    const raw = [];
    const gold = [[0,f],[-1,f],[1,f],[-1,0],[1,0],[0,-f]];
    const silver = [[0,f],[-1,f],[1,f],[-1,-f],[1,-f]];
    const king = [[0,1],[1,1],[1,0],[1,-1],[0,-1],[-1,-1],[-1,0],[-1,1]];
    const bishopDirs = [[1,1],[1,-1],[-1,1],[-1,-1]];
    const rookDirs = [[0,1],[1,0],[0,-1],[-1,0]];

    switch (type) {
      case 'P': pushStepMoves(raw, s, x, y, [[0, f]]); break;
      case 'L': pushSlideMoves(raw, s, x, y, [[0, f]]); break;
      case 'N': pushStepMoves(raw, s, x, y, [[-1, 2 * f], [1, 2 * f]]); break;
      case 'S': pushStepMoves(raw, s, x, y, silver); break;
      case 'G': case '+P': case '+L': case '+N': case '+S': pushStepMoves(raw, s, x, y, gold); break;
      case 'K': pushStepMoves(raw, s, x, y, king); break;
      case 'B': pushSlideMoves(raw, s, x, y, bishopDirs); break;
      case 'R': pushSlideMoves(raw, s, x, y, rookDirs); break;
      case '+B':
        pushSlideMoves(raw, s, x, y, bishopDirs);
        pushStepMoves(raw, s, x, y, rookDirs);
        break;
      case '+R':
        pushSlideMoves(raw, s, x, y, rookDirs);
        pushStepMoves(raw, s, x, y, bishopDirs);
        break;
    }
    const out = [];
    for (const m of raw) addPromotionVariants(out, s, m);
    return out;
  }

  function attacksSquare(s, fromX, fromY, toX, toY) {
    const p = s.board.get(coordKey(fromX, fromY));
    if (!p) return false;
    const dx = toX - fromX, dy = toY - fromY;
    const side = p.side;
    const f = side === 'b' ? -1 : 1;
    const type = p.type;
    const stepHas = (dirs) => dirs.some(([a,b]) => a === dx && b === dy);
    const clearLine = (sx, sy) => {
      let x = fromX + sx, y = fromY + sy;
      while (inBoard(x, y)) {
        if (x === toX && y === toY) return true;
        if (s.board.has(coordKey(x, y))) return false;
        x += sx; y += sy;
      }
      return false;
    };
    const gold = [[0,f],[-1,f],[1,f],[-1,0],[1,0],[0,-f]];
    const silver = [[0,f],[-1,f],[1,f],[-1,-f],[1,-f]];
    const king = [[0,1],[1,1],[1,0],[1,-1],[0,-1],[-1,-1],[-1,0],[-1,1]];
    switch (type) {
      case 'P': return dx === 0 && dy === f;
      case 'L': return dx === 0 && Math.sign(dy) === Math.sign(f) && clearLine(0, f);
      case 'N': return stepHas([[-1, 2*f], [1, 2*f]]);
      case 'S': return stepHas(silver);
      case 'G': case '+P': case '+L': case '+N': case '+S': return stepHas(gold);
      case 'K': return stepHas(king);
      case 'B': return Math.abs(dx) === Math.abs(dy) && dx !== 0 && clearLine(Math.sign(dx), Math.sign(dy));
      case 'R': return ((dx === 0 && dy !== 0) || (dy === 0 && dx !== 0)) && clearLine(Math.sign(dx), Math.sign(dy));
      case '+B':
        if (stepHas([[0,1],[1,0],[0,-1],[-1,0]])) return true;
        return Math.abs(dx) === Math.abs(dy) && dx !== 0 && clearLine(Math.sign(dx), Math.sign(dy));
      case '+R':
        if (stepHas([[1,1],[1,-1],[-1,1],[-1,-1]])) return true;
        return ((dx === 0 && dy !== 0) || (dy === 0 && dx !== 0)) && clearLine(Math.sign(dx), Math.sign(dy));
      default: return false;
    }
  }

  function findKing(s, side) {
    for (const [k, p] of s.board.entries()) {
      if (p.side === side && p.type === 'K') {
        const [x, y] = k.split(',').map(Number);
        return { x, y };
      }
    }
    return null;
  }

  function isSquareAttacked(s, x, y, bySide) {
    for (const [k, p] of s.board.entries()) {
      if (p.side !== bySide) continue;
      const [fx, fy] = k.split(',').map(Number);
      if (attacksSquare(s, fx, fy, x, y)) return true;
    }
    return false;
  }

  function isInCheck(s, side) {
    const king = findKing(s, side);
    if (!king) return false;
    return isSquareAttacked(s, king.x, king.y, otherSide(side));
  }

  function hasUnpromotedPawnOnFile(s, side, file) {
    for (let y = 1; y <= 9; y++) {
      const p = s.board.get(coordKey(file, y));
      if (p && p.side === side && p.type === 'P') return true;
    }
    return false;
  }

  function dropAllowedByRank(side, type, y) {
    if (type === 'P' || type === 'L') return y !== lastRank(side);
    if (type === 'N') return side === 'b' ? y > 2 : y < 8;
    return true;
  }

  function pseudoDropMoves(s) {
    const out = [];
    const side = s.side;
    for (const type of HAND_ORDER) {
      if ((s.hands[side][type] || 0) <= 0) continue;
      for (let x = 1; x <= 9; x++) {
        if (type === 'P' && hasUnpromotedPawnOnFile(s, side, x)) continue;
        for (let y = 1; y <= 9; y++) {
          if (s.board.has(coordKey(x, y))) continue;
          if (!dropAllowedByRank(side, type, y)) continue;
          out.push({ drop: type, to: { x, y }, promote: false });
        }
      }
    }
    return out;
  }

  function moveObjToUsi(m) {
    if (m.drop) return m.drop + '*' + squareToUsi(m.to.x, m.to.y);
    return squareToUsi(m.from.x, m.from.y) + squareToUsi(m.to.x, m.to.y) + (m.promote ? '+' : '');
  }

  function parseUsiMove(usi) {
    if (/^[PLNSGBR]\*[1-9][a-i]$/.test(usi)) {
      return { drop: usi[0], to: usiToSquare(usi.slice(2, 4)), promote: false };
    }
    if (/^[1-9][a-i][1-9][a-i]\+?$/.test(usi)) {
      return { from: usiToSquare(usi.slice(0, 2)), to: usiToSquare(usi.slice(2, 4)), promote: usi.endsWith('+') };
    }
    throw new Error('USI指し手が不正です: ' + usi);
  }

  function applyMove(s, usi) {
    const m = typeof usi === 'string' ? parseUsiMove(usi) : usi;
    const side = s.side;
    if (m.drop) {
      if ((s.hands[side][m.drop] || 0) <= 0) throw new Error('持駒がありません: ' + moveObjToUsi(m));
      if (s.board.has(coordKey(m.to.x, m.to.y))) throw new Error('駒打ち先が空ではありません: ' + moveObjToUsi(m));
      s.hands[side][m.drop]--;
      s.board.set(coordKey(m.to.x, m.to.y), { side, type: m.drop });
    } else {
      const fromKey = coordKey(m.from.x, m.from.y);
      const toKey = coordKey(m.to.x, m.to.y);
      const piece = s.board.get(fromKey);
      if (!piece || piece.side !== side) throw new Error('移動元に自分の駒がありません: ' + moveObjToUsi(m));
      const captured = s.board.get(toKey);
      if (captured) {
        if (captured.side === side) throw new Error('自分の駒を取る手です: ' + moveObjToUsi(m));
        const capType = unpromote(captured.type);
        s.hands[side][capType] = (s.hands[side][capType] || 0) + 1;
      }
      s.board.delete(fromKey);
      s.board.set(toKey, { side, type: m.promote ? '+' + piece.type : piece.type });
    }
    s.side = otherSide(side);
    return s;
  }

  function givesPawnDropMate(s, move) {
    if (!move.drop || move.drop !== 'P') return false;
    const after = cloneState(s);
    applyMove(after, moveObjToUsi(move));
    const opponent = after.side;
    if (!isInCheck(after, opponent)) return false;
    return legalMoves(after, { checkPawnDropMate: true }).length === 0;
  }

  function legalMoves(s, options = {}) {
    const checkPawnDropMate = options.checkPawnDropMate !== false;
    const side = s.side;
    const pseudo = [];
    for (const [k, p] of s.board.entries()) {
      if (p.side !== side) continue;
      const [x, y] = k.split(',').map(Number);
      pseudo.push(...pseudoBoardMovesForPiece(s, x, y));
    }
    pseudo.push(...pseudoDropMoves(s));
    const out = [];
    for (const m of pseudo) {
      if (checkPawnDropMate && givesPawnDropMate(s, m)) continue;
      const after = cloneState(s);
      try { applyMove(after, moveObjToUsi(m)); }
      catch (_) { continue; }
      if (!isInCheck(after, side)) out.push(moveObjToUsi(m));
    }
    return out.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  }

  function encodeMoves(moves, handicap = 'HIRATE') {
    let s = initialState(handicap);
    let x = 0n;
    let mul = 1n;
    for (const usi of moves) {
      const list = legalMoves(s);
      const idx = list.indexOf(usi);
      if (idx < 0) throw new Error('合法手リストにない指し手です: ' + usi);
      x += BigInt(idx + 1) * mul;
      mul *= BigInt(list.length + 1);
      applyMove(s, usi);
    }
    return intToPayload(x);
  }

  function intToPayload(x) {
    if (x === 0n) return '';
    let out = '';
    while (x > 0n) {
      out += ALPHABET[Number(x % 64n)];
      x /= 64n;
    }
    return out;
  }

  function payloadToInt(payload) {
    let x = 0n;
    let pow = 1n;
    for (const ch of payload) {
      const v = ALPHABET.indexOf(ch);
      if (v < 0) throw new Error('payloadに使えない文字があります: ' + ch);
      x += BigInt(v) * pow;
      pow *= 64n;
    }
    return x;
  }

  function decodePayload(payload, handicap = 'HIRATE') {
    if (!/^[A-Za-z0-9_-]*$/.test(payload)) throw new Error('payloadはbase64url文字だけで入力してください');
    if (payload.length > 0 && payload[payload.length - 1] === 'A') {
      throw new Error('非カノニカルです。payload末尾の A は不要です');
    }
    let x = payloadToInt(payload);
    let s = initialState(handicap);
    const moves = [];
    while (true) {
      const list = legalMoves(s);
      const radix = BigInt(list.length + 1);
      const d = Number(x % radix);
      x /= radix;
      if (d === 0) {
        if (x !== 0n) throw new Error('終端後に余分なデータがあります');
        const canonical = encodeMoves(moves, handicap);
        if (canonical !== payload) throw new Error('非カノニカルです。正規表現は ' + canonical + ' です');
        return moves;
      }
      if (d < 1 || d > list.length) throw new Error('payloadがこの局面の合法手数を超えています');
      const usi = list[d - 1];
      moves.push(usi);
      applyMove(s, usi);
      if (moves.length > 2000) throw new Error('手数が多すぎるため中断しました');
    }
  }

  function fullWidthToHalf(s) {
    return s.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  }
  function parseFileChar(ch) {
    const n = Number(fullWidthToHalf(ch));
    return n >= 1 && n <= 9 ? n : 0;
  }
  function parseRankChar(ch) {
    const idx = '一二三四五六七八九'.indexOf(ch);
    if (idx >= 0) return idx + 1;
    const n = Number(fullWidthToHalf(ch));
    return n >= 1 && n <= 9 ? n : 0;
  }
  function stripMoveLine(raw) {
    let s = fullWidthToHalf(raw).replace(/^[\s　]*\d+[\s　]+/, '');
    s = s.replace(/（/g, '(').replace(/）/g, ')');
    const sourceMatch = s.match(/\(([0-9０-９]{2})\)/);
    let source = null;
    if (sourceMatch) {
      const two = fullWidthToHalf(sourceMatch[1]);
      if (two !== '00') source = { x: Number(two[0]), y: Number(two[1]) };
    }
    s = s.replace(/\([^)]*\)/g, '');
    s = s.replace(/[\s　]/g, '');
    return { text: s, source };
  }

  function parsePieceText(rest) {
    let t = rest.replace(/[右左直上引寄行打]/g, '');
    let drop = rest.includes('打');
    let promote = null;
    if (t.includes('不成')) {
      promote = false;
      t = t.replace('不成', '');
    }
    const promoted = [
      ['成香', '+L'], ['成桂', '+N'], ['成銀', '+S'],
      ['と', '+P'], ['杏', '+L'], ['圭', '+N'], ['全', '+S'], ['馬', '+B'], ['龍', '+R'], ['竜', '+R']
    ];
    for (const [label, type] of promoted) {
      if (t.startsWith(label)) return { piece: type, drop, promote };
    }
    const baseMap = { '歩': 'P', '香': 'L', '桂': 'N', '銀': 'S', '金': 'G', '角': 'B', '飛': 'R', '玉': 'K', '王': 'K' };
    const first = t[0];
    const piece = baseMap[first] || null;
    if (piece && t.includes('成')) promote = true;
    return { piece, drop, promote };
  }

  function parseKifMoveText(text, source, prevDest) {
    if (!text) return null;
    for (const word of MOVE_END_WORDS) {
      if (text.startsWith(word)) return { end: true };
    }
    let to, rest;
    if (text.startsWith('同')) {
      if (!prevDest) throw new Error('「同」の前の着手地点がありません');
      to = { ...prevDest };
      rest = text.slice(1).replace(/^　*/, '');
    } else {
      if (text.length < 3) throw new Error('指し手が短すぎます: ' + text);
      const file = parseFileChar(text[0]);
      const rank = parseRankChar(text[1]);
      if (!file || !rank) throw new Error('着手地点を読めません: ' + text);
      to = { x: file, y: rank };
      rest = text.slice(2);
    }
    const p = parsePieceText(rest);
    return { to, source, piece: p.piece, drop: p.drop, promote: p.promote, raw: text };
  }

  function moveMatchesKifDescriptor(s, usi, d) {
    const m = parseUsiMove(usi);
    if (m.to.x !== d.to.x || m.to.y !== d.to.y) return false;

    // KIFの「打」がある手だけを駒打ちとして扱う。
    // 例: 「２六飛(96)」は 9f2f の移動であって、R*2f ではない。
    // 以前は m.drop だけで分岐していたため、同じ駒種・同じ着地点の移動手と駒打ちが
    // 両方合法な局面で「複数の合法手に一致」してしまっていた。
    if (d.drop) {
      if (!m.drop) return false;
      if (d.source) return false;
      if (d.piece && d.piece[0] === '+') return false;
      if (d.piece && d.piece !== m.drop) return false;
      return true;
    }
    if (m.drop) return false;

    if (d.source && (m.from.x !== d.source.x || m.from.y !== d.source.y)) return false;
    const piece = s.board.get(coordKey(m.from.x, m.from.y));
    if (!piece) return false;
    if (d.piece && piece.type !== d.piece) return false;
    if (d.promote !== null && m.promote !== d.promote) return false;
    // 「成」がない任意成は、不成表記が省略されたものとして扱う。
    // ただし強制成は表記ゆれとして許容する。
    if (d.promote === null && m.promote && moveCanChoosePromotion(s, usi)) return false;
    return true;
  }

  function parseKifGame(kif) {
    const lines = kif.split(/\r?\n/);
    let handicap = 'HIRATE';
    let handicapSpecified = false;
    for (let lineNo = 0; lineNo < lines.length; lineNo++) {
      const match = lines[lineNo].match(/^\s*手合割\s*[：:]\s*(.*?)\s*$/);
      if (!match) continue;
      const kifName = match[1];
      const parsedHandicap = HANDICAP_BY_KIF_NAME.get(kifName);
      if (!parsedHandicap) {
        throw new Error((lineNo + 1) + '行目: 未対応の手合割です: ' + kifName);
      }
      if (handicapSpecified && handicap !== parsedHandicap) {
        throw new Error((lineNo + 1) + '行目: 手合割の指定が競合しています');
      }
      handicap = parsedHandicap;
      handicapSpecified = true;
    }

    let s = initialState(handicap);
    let prevDest = null;
    const moves = [];
    for (let lineNo = 0; lineNo < lines.length; lineNo++) {
      const line = lines[lineNo];
      const normalizedLine = fullWidthToHalf(line);
      const moveNoMatch = normalizedLine.match(/^\s*(\d+)\s+/);
      if (!moveNoMatch) continue;
      const moveNo = Number(moveNoMatch[1]);
      const { text, source } = stripMoveLine(line);
      const desc = parseKifMoveText(text, source, prevDest);
      if (!desc) continue;
      if (desc.end) break;
      const list = legalMoves(s);
      const matches = list.filter(usi => moveMatchesKifDescriptor(s, usi, desc));
      if (matches.length !== 1) {
        const hint = matches.length === 0 ? '一致する合法手がありません' : '複数の合法手に一致しました: ' + matches.join(', ');
        const shown = text + (source ? '(' + source.x + source.y + ')' : '');
        throw new Error((lineNo + 1) + '行目（' + moveNo + '手目）「' + shown + '」: ' + hint);
      }
      const usi = matches[0];
      moves.push(usi);
      const parsed = parseUsiMove(usi);
      prevDest = { ...parsed.to };
      applyMove(s, usi);
    }
    return { handicap, moves };
  }

  function parseKif(kif) {
    return parseKifGame(kif).moves;
  }

  function moveCanChoosePromotion(s, usi) {
    const m = parseUsiMove(usi);
    if (m.drop) return false;
    const p = s.board.get(coordKey(m.from.x, m.from.y));
    if (!p || !canPromoteType(p.type)) return false;
    const forced = (p.type === 'P' || p.type === 'L') ? m.to.y === lastRank(p.side)
      : p.type === 'N' ? (p.side === 'b' ? m.to.y <= 2 : m.to.y >= 8)
      : false;
    return !forced && (promotionZone(p.side, m.from.y) || promotionZone(p.side, m.to.y));
  }

  function kifNotationForMove(s, usi, prevDest) {
    const m = parseUsiMove(usi);
    const sideMark = s.side === 'b' ? '▲' : '△';
    const same = prevDest && prevDest.x === m.to.x && prevDest.y === m.to.y;
    const dest = same ? '同　' : squareToJP(m.to.x, m.to.y);
    if (m.drop) {
      return sideMark + dest + PIECE_JA[m.drop] + '打';
    }
    const p = s.board.get(coordKey(m.from.x, m.from.y));
    let pieceText;
    if (m.promote) pieceText = PIECE_JA[p.type] + '成';
    else pieceText = PIECE_JA[p.type] + (moveCanChoosePromotion(s, usi) ? '不成' : '');
    return sideMark + dest + pieceText + '(' + m.from.x + m.from.y + ')';
  }

  function buildKifText(moves, handicap = 'HIRATE') {
    const definition = handicapDefinition(handicap);
    let s = initialState(handicap);
    let prevDest = null;
    const out = ['手合割：' + definition.label];
    if (handicap === 'HIRATE') {
      out.push('先手：先手', '後手：後手');
    } else {
      out.push('下手：下手', '上手：上手');
    }
    out.push('手数----指手---------消費時間--');
    for (let i = 0; i < moves.length; i++) {
      const usi = moves[i];
      const notation = kifNotationForMove(s, usi, prevDest);
      out.push(String(i + 1).padStart(4, ' ') + ' ' + notation.slice(1));
      const m = parseUsiMove(usi);
      prevDest = { ...m.to };
      applyMove(s, usi);
    }
    return out.join('\n');
  }

  function statesFromMoves(moves, handicap = 'HIRATE') {
    const states = [initialState(handicap)];
    let s = initialState(handicap);
    for (const usi of moves) {
      const next = cloneState(s);
      applyMove(next, usi);
      states.push(next);
      s = next;
    }
    return states;
  }

  function handText(hand) {
    const parts = [];
    for (const t of HAND_ORDER) {
      const n = hand[t] || 0;
      if (n > 0) parts.push(PIECE_JA[t] + (n > 1 ? n : ''));
    }
    return parts.length ? parts.join('　') : 'なし';
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[ch]);
  }

  function pieceImagePath(side, type) {
    const prefix = side === 'b' ? 'black' : 'white';
    const kind = type === 'K' && side === 'w' ? 'king' : PIECE_IMAGE_KINDS[type];
    return 'image/' + prefix + '_' + kind + '.png';
  }

  function pieceImageHtml(side, type, extraClass = '') {
    const classes = ['piece', side === 'w' ? 'white' : 'black', isPromoted(type) ? 'promoted' : '', extraClass]
      .filter(Boolean)
      .join(' ');
    const label = sideName(side) + (PIECE_JA[type] || type);
    return '<img class="' + escapeHtml(classes) + '" src="' + escapeHtml(pieceImagePath(side, type)) + '" alt="' + escapeHtml(PIECE_JA[type] || type) + '" title="' + escapeHtml(label) + '" draggable="false">';
  }

  function handHtml(hand, side, selected) {
    const parts = [];
    for (const t of HAND_ORDER) {
      const n = hand[t] || 0;
      if (n > 0) {
        const selectedClass = selected && selected.source === 'hand' && selected.side === side && selected.type === t ? ' selected' : '';
        const label = sideName(side) + 'の' + PIECE_JA[t] + 'を選択';
        parts.push('<span class="hand-item hand-select' + selectedClass + '" data-hand-side="' + side + '" data-piece-type="' + t + '" role="button" tabindex="0" title="' + escapeHtml(label) + '">' + pieceImageHtml(side, t, 'hand-piece') + (n > 1 ? '<span class="hand-count">' + n + '</span>' : '') + '</span>');
      }
    }
    return parts.length ? parts.join('') : '<span class="hand-none">' + escapeHtml(handText(hand)) + '</span>';
  }

  function replayNotations(moves, handicap = 'HIRATE') {
    let s = initialState(handicap);
    let prevDest = null;
    const rows = [];
    for (let i = 0; i < moves.length; i++) {
      const usi = moves[i];
      const text = kifNotationForMove(s, usi, prevDest);
      const m = parseUsiMove(usi);
      rows.push({ no: i + 1, text, usi });
      prevDest = { ...m.to };
      applyMove(s, usi);
    }
    return rows;
  }

  function participantName(side, handicap = 'HIRATE') {
    handicapDefinition(handicap);
    if (handicap === 'HIRATE') return side === 'b' ? '先手' : '後手';
    return side === 'b' ? '下手' : '上手';
  }

  function makeShareUrl(payload, handicap = 'HIRATE', baseUrl = SHARE_BASE_URL) {
    handicapDefinition(handicap);
    const params = [];
    if (handicap !== 'HIRATE') params.push('h=' + encodeURIComponent(handicap));
    if (payload) params.push('k=' + encodeURIComponent(payload));
    return params.length ? baseUrl + '?' + params.join('&') : baseUrl;
  }

  function parseShareParams(search) {
    const params = search instanceof URLSearchParams ? search : new URLSearchParams(search);
    let handicap = 'HIRATE';
    if (params.has('h')) {
      handicap = params.get('h') || '';
      handicapDefinition(handicap);
    }
    return { handicap, payload: params.has('k') ? (params.get('k') || '') : '' };
  }

  const api = {
    initialState, legalMoves, encodeMoves, decodePayload, parseKif, parseKifGame, buildKifText,
    parseUsiMove, applyMove, statesFromMoves, replayNotations,
    makeShareUrl, parseShareParams,
    pieceJa: PIECE_JA
  };
  if (typeof globalThis !== 'undefined') globalThis.K1Shogi = api;

  function initUI() {
    const els = {
      handicap: document.getElementById('handicapSelect'),
      payload: document.getElementById('payloadInput'),
      url: document.getElementById('urlInput'),
      kif: document.getElementById('kifText'),
      status: document.getElementById('status'),
      board: document.getElementById('board'),
      topHandTitle: document.getElementById('topHandTitle'),
      topHandPieces: document.getElementById('topHandPieces'),
      bottomHandTitle: document.getElementById('bottomHandTitle'),
      bottomHandPieces: document.getElementById('bottomHandPieces'),
      moveCounter: document.getElementById('moveCounter'),
      moveList: document.getElementById('moveList'),
      decodeBtn: document.getElementById('decodeBtn'),
      loadKifBtn: document.getElementById('loadKifBtn'),
      exportKifBtn: document.getElementById('exportKifBtn'),
      copyUrlBtn: document.getElementById('copyUrlBtn'),
      copyKifBtn: document.getElementById('copyKifBtn'),
      resetBtn: document.getElementById('resetBtn'),
      firstBtn: document.getElementById('firstBtn'),
      prevBtn: document.getElementById('prevBtn'),
      nextBtn: document.getElementById('nextBtn'),
      lastBtn: document.getElementById('lastBtn'),
      mainLineBtn: document.getElementById('mainLineBtn'),
      flipBoardBtn: document.getElementById('flipBoardBtn')
    };
    for (const definition of Object.values(HANDICAPS)) {
      const option = document.createElement('option');
      option.value = definition.id;
      option.textContent = definition.label;
      els.handicap.appendChild(option);
    }
    let app = { handicap: 'HIRATE', moves: [], states: statesFromMoves([]), step: 0, flipped: false, editState: null, selected: null };

    function setStatus(message, kind = '') {
      els.status.textContent = message || '';
      els.status.className = 'status' + (kind ? ' ' + kind : '');
    }

    function updateUrlFields(payload, handicap) {
      els.handicap.value = handicap;
      els.payload.value = payload;
      els.url.value = makeShareUrl(payload, handicap);
    }

    function currentState() {
      return app.editState || app.states[app.step];
    }

    function ensureEditState() {
      if (!app.editState) app.editState = cloneState(app.states[app.step]);
      return app.editState;
    }

    function showEdited(message) {
      app.selected = null;
      renderAll(false);
      setStatus(message || '盤面を編集しました。本譜で戻せます', 'ok');
    }

    function returnToMainLine(message) {
      app.editState = null;
      app.selected = null;
      renderAll(false);
      setStatus(message || '本譜に戻しました', 'ok');
    }

    function goToStep(step) {
      app.step = Math.max(0, Math.min(app.moves.length, step));
      app.editState = null;
      app.selected = null;
      renderAll(false);
    }

    function updateMainLineButton() {
      els.mainLineBtn.classList.toggle('hidden', !app.editState);
    }

    function selectBoardPiece(x, y) {
      const p = currentState().board.get(coordKey(x, y));
      if (!p) return;
      app.selected = { source: 'board', x, y };
      renderBoard();
      updateMainLineButton();
    }

    function selectHandPiece(side, type) {
      const count = currentState().hands[side][type] || 0;
      if (count <= 0) return;
      if (app.selected && app.selected.source === 'hand' && app.selected.side === side && app.selected.type === type) {
        app.selected = null;
      } else {
        app.selected = { source: 'hand', side, type };
      }
      renderBoard();
      updateMainLineButton();
    }

    function moveSelectedBoardPieceToSquare(x, y) {
      const selected = app.selected;
      if (!selected || selected.source !== 'board') return;
      if (selected.x === x && selected.y === y) {
        app.selected = null;
        renderBoard();
        updateMainLineButton();
        return;
      }

      const s = ensureEditState();
      const fromKey = coordKey(selected.x, selected.y);
      const toKey = coordKey(x, y);
      const piece = s.board.get(fromKey);
      if (!piece) {
        app.selected = null;
        renderAll(false);
        return;
      }

      const target = s.board.get(toKey);
      s.board.delete(fromKey);
      if (target && target.side === piece.side) {
        s.board.set(fromKey, target);
      } else if (target) {
        const captured = unpromote(target.type);
        s.hands[piece.side][captured] = (s.hands[piece.side][captured] || 0) + 1;
      }
      s.board.set(toKey, piece);
      showEdited();
    }

    function dropSelectedHandPieceToSquare(x, y) {
      const selected = app.selected;
      if (!selected || selected.source !== 'hand') return;

      const s = ensureEditState();
      if ((s.hands[selected.side][selected.type] || 0) <= 0) {
        app.selected = null;
        renderAll(false);
        return;
      }

      const toKey = coordKey(x, y);
      const target = s.board.get(toKey);
      if (target) {
        const captured = unpromote(target.type);
        const handSide = target.side === selected.side ? target.side : selected.side;
        s.hands[handSide][captured] = (s.hands[handSide][captured] || 0) + 1;
      }
      s.hands[selected.side][selected.type]--;
      s.board.set(toKey, { side: selected.side, type: selected.type });
      showEdited();
    }

    function moveSelectedBoardPieceToHand(side) {
      const selected = app.selected;
      if (!selected || selected.source !== 'board') return;

      const s = ensureEditState();
      const key = coordKey(selected.x, selected.y);
      const piece = s.board.get(key);
      if (!piece) {
        app.selected = null;
        renderAll(false);
        return;
      }

      const handType = unpromote(piece.type);
      s.board.delete(key);
      s.hands[side][handType] = (s.hands[side][handType] || 0) + 1;
      showEdited();
    }

    function removeBoardPieceToOwnHand(x, y) {
      if (!currentState().board.has(coordKey(x, y))) return;
      const s = ensureEditState();
      const key = coordKey(x, y);
      const piece = s.board.get(key);
      const handType = unpromote(piece.type);
      s.board.delete(key);
      s.hands[piece.side][handType] = (s.hands[piece.side][handType] || 0) + 1;
      showEdited();
    }

    function cyclePieceVariantAt(x, y) {
      const current = currentState().board.get(coordKey(x, y));
      if (!current) return;
      const s = ensureEditState();
      const piece = s.board.get(coordKey(x, y));

      const baseType = unpromote(piece.type);
      if (!canPromoteType(baseType)) {
        piece.side = otherSide(piece.side);
        showEdited('駒の向きを反転しました。本譜で戻せます');
        return;
      }

      if (!piece.variantBaseSide || piece.variantBaseType !== baseType) {
        piece.variantBaseSide = piece.side;
        piece.variantBaseType = baseType;
        piece.variantStep = isPromoted(piece.type) ? 0 : -1;
      }

      piece.variantStep = (piece.variantStep + 1) % 4;
      const reverseSide = otherSide(piece.variantBaseSide);
      const variants = [
        { side: piece.variantBaseSide, type: '+' + baseType },
        { side: piece.variantBaseSide, type: baseType },
        { side: reverseSide, type: '+' + baseType },
        { side: reverseSide, type: baseType }
      ];
      const next = variants[piece.variantStep];
      piece.side = next.side;
      piece.type = next.type;
      showEdited();
    }

    function handleBoardSquareClick(x, y) {
      if (app.selected && app.selected.source === 'board') {
        moveSelectedBoardPieceToSquare(x, y);
        return;
      }
      if (app.selected && app.selected.source === 'hand') {
        dropSelectedHandPieceToSquare(x, y);
        return;
      }
      selectBoardPiece(x, y);
    }

    function bindBoardEvents() {
      els.board.querySelectorAll('td[data-x][data-y]').forEach(td => {
        const x = Number(td.dataset.x);
        const y = Number(td.dataset.y);
        td.addEventListener('click', () => handleBoardSquareClick(x, y));
        td.addEventListener('contextmenu', event => {
          event.preventDefault();
          removeBoardPieceToOwnHand(x, y);
        });
        td.addEventListener('dblclick', event => {
          event.preventDefault();
          cyclePieceVariantAt(x, y);
        });
      });
    }

    function handleHandClick(event) {
      const target = event.target && event.target.closest ? event.target : event.target.parentElement;
      const item = target ? target.closest('.hand-select[data-hand-side][data-piece-type]') : null;
      if (item) {
        selectHandPiece(item.dataset.handSide, item.dataset.pieceType);
        return;
      }
      const side = event.currentTarget.dataset.side;
      if (side) moveSelectedBoardPieceToHand(side);
    }

    function handleHandKeydown(event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = event.target && event.target.closest ? event.target : event.target.parentElement;
      const item = target ? target.closest('.hand-select[data-hand-side][data-piece-type]') : null;
      if (!item) return;
      event.preventDefault();
      selectHandPiece(item.dataset.handSide, item.dataset.pieceType);
    }

    function renderBoard() {
      const s = currentState();
      const topSide = app.flipped ? 'b' : 'w';
      const bottomSide = app.flipped ? 'w' : 'b';
      els.topHandTitle.textContent = (topSide === 'b' ? '▲ ' : '△ ') + participantName(topSide, app.handicap) + '持駒';
      els.bottomHandTitle.textContent = (bottomSide === 'b' ? '▲ ' : '△ ') + participantName(bottomSide, app.handicap) + '持駒';
      els.topHandPieces.dataset.side = topSide;
      els.bottomHandPieces.dataset.side = bottomSide;
      els.topHandPieces.innerHTML = handHtml(s.hands[topSide], topSide, app.selected);
      els.bottomHandPieces.innerHTML = handHtml(s.hands[bottomSide], bottomSide, app.selected);
      els.moveCounter.textContent = app.editState ? '編集局面 ' + app.step + ' / ' + app.moves.length : app.step + ' / ' + app.moves.length;
      els.board.classList.toggle('flipped', app.flipped);
      els.flipBoardBtn.setAttribute('aria-pressed', app.flipped ? 'true' : 'false');
      const last = !app.editState && app.step > 0 ? parseUsiMove(app.moves[app.step - 1]).to : null;
      const files = app.flipped ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [9, 8, 7, 6, 5, 4, 3, 2, 1];
      const ranks = app.flipped ? [9, 8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
      let html = '<thead><tr>';
      for (const x of files) html += '<th class="file-label">' + x + '</th>';
      html += '<th class="corner-label"></th></tr></thead><tbody>';
      for (const y of ranks) {
        html += '<tr>';
        for (const x of files) {
          const p = s.board.get(coordKey(x, y));
          const isLast = last && last.x === x && last.y === y;
          const isSelected = app.selected && app.selected.source === 'board' && app.selected.x === x && app.selected.y === y;
          const classes = [];
          if (isLast) classes.push('last');
          if (isSelected) classes.push('selected');
          html += '<td class="' + classes.join(' ') + '" data-x="' + x + '" data-y="' + y + '">';
          if (p) {
            html += pieceImageHtml(p.side, p.type);
          }
          html += '</td>';
        }
        html += '<th class="rank-label">' + JP_RANKS[y] + '</th></tr>';
      }
      html += '</tbody>';
      els.board.innerHTML = html;
      bindBoardEvents();
    }

    function renderMoves() {
      const rows = replayNotations(app.moves, app.handicap);
      let html = '';
      for (const row of rows) {
        const cur = row.no === app.step;
        html += '<tr class="clickable ' + (cur ? 'current' : '') + '" data-step="' + row.no + '"><td>' + row.no + '</td><td>' + row.text + '</td><td>' + row.usi + '</td></tr>';
      }
      if (!rows.length) html = '<tr><td colspan="3" class="muted-cell">指し手なし</td></tr>';
      els.moveList.innerHTML = html;
      els.moveList.querySelectorAll('tr[data-step]').forEach(tr => {
        tr.addEventListener('click', () => { goToStep(Number(tr.dataset.step)); });
      });
    }

    function renderAll(movesChanged = true) {
      renderBoard();
      if (movesChanged) renderMoves();
      updateMainLineButton();
    }

    function setGame(handicap, moves, message) {
      handicapDefinition(handicap);
      app.handicap = handicap;
      app.moves = moves.slice();
      app.states = statesFromMoves(app.moves, app.handicap);
      app.step = app.moves.length;
      app.editState = null;
      app.selected = null;
      const payload = encodeMoves(app.moves, app.handicap);
      updateUrlFields(payload, app.handicap);
      renderAll(true);
      setStatus(message || (app.moves.length + '手を読み込みました'), 'ok');
    }

    function loadFromPayload() {
      try {
        const handicap = els.handicap.value;
        const payload = els.payload.value.trim();
        const moves = decodePayload(payload, handicap);
        setGame(handicap, moves, 'payloadから' + moves.length + '手を復元しました');
      } catch (e) {
        setStatus(e.message, 'err');
      }
    }

    function loadFromKif() {
      try {
        const game = parseKifGame(els.kif.value);
        setGame(game.handicap, game.moves, 'KIFから' + game.moves.length + '手を読み込み、kを生成しました');
        if (game.moves.length === 0) setStatus('KIFの指し手が見つかりませんでした。初期局面として扱います', 'ok');
      } catch (e) {
        setStatus(e.message, 'err');
      }
    }

    function exportKif() {
      els.kif.value = buildKifText(app.moves, app.handicap);
      setStatus('現在の棋譜をKIF欄に出力しました', 'ok');
    }

    async function copyText(text, okMessage) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const t = document.createElement('textarea');
          t.value = text;
          document.body.appendChild(t);
          t.select();
          document.execCommand('copy');
          document.body.removeChild(t);
        }
        setStatus(okMessage, 'ok');
      } catch (e) {
        setStatus('コピーできませんでした: ' + e.message, 'err');
      }
    }

    els.decodeBtn.addEventListener('click', loadFromPayload);
    els.loadKifBtn.addEventListener('click', loadFromKif);
    els.exportKifBtn.addEventListener('click', exportKif);
    els.copyUrlBtn.addEventListener('click', () => copyText(els.url.value, 'URLをコピーしました'));
    els.copyKifBtn.addEventListener('click', () => {
      if (!els.kif.value.trim()) exportKif();
      copyText(els.kif.value, 'KIFをコピーしました');
    });
    els.resetBtn.addEventListener('click', () => setGame(app.handicap, [], '初期局面に戻しました'));
    els.firstBtn.addEventListener('click', () => goToStep(0));
    els.prevBtn.addEventListener('click', () => goToStep(app.step - 1));
    els.nextBtn.addEventListener('click', () => goToStep(app.step + 1));
    els.lastBtn.addEventListener('click', () => goToStep(app.moves.length));
    els.mainLineBtn.addEventListener('click', () => returnToMainLine());
    els.flipBoardBtn.addEventListener('click', () => { app.flipped = !app.flipped; renderAll(false); });
    els.topHandPieces.addEventListener('click', handleHandClick);
    els.bottomHandPieces.addEventListener('click', handleHandClick);
    els.topHandPieces.addEventListener('keydown', handleHandKeydown);
    els.bottomHandPieces.addEventListener('keydown', handleHandKeydown);

    const params = new URLSearchParams(location.search);
    if (params.has('h') || params.has('k')) {
      try {
        const shared = parseShareParams(params);
        els.handicap.value = shared.handicap;
        els.payload.value = shared.payload;
        loadFromPayload();
      } catch (e) {
        setStatus(e.message, 'err');
      }
    } else {
      setGame('HIRATE', [], 'KIFを貼るか、k payloadを入力してね');
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initUI);
  }
})();

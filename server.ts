// server.ts
import { createServer } from 'http';
import { parse } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

interface Player { id: string; nickname: string; x: number; y: number; wallsLeft: number; targetRow: number; }
interface Wall { x: number; y: number; orientation: 'horizontal' | 'vertical'; }
interface GameState { roomId: string; status: 'waiting' | 'playing' | 'finished'; players: { player1: Player | null; player2: Player | null; }; spectators: string[]; walls: Wall[]; turn: 'player1' | 'player2'; winner: string | null; }
interface RoomSession { state: GameState; sockets: Map<string, WebSocket>; }

const rooms = new Map<string, RoomSession>();
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Quoridor WebSocket Server Running\n');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const { pathname } = parse(request.url || '');
  if (pathname === '/api/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

wss.on('connection', (clientSocket: WebSocket, request) => {
  const { query } = parse(request.url || '', true);
  const roomId = ((query.roomId as string) || 'lobby').toLowerCase();
  const nickname = (query.nickname as string) || '익명';
  const socketId = Math.random().toString(36).substring(2, 9);

  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      state: { roomId, status: 'waiting', players: { player1: null, player2: null }, spectators: [], walls: [], turn: 'player1', winner: null },
      sockets: new Map(),
    });
  }

  const session = rooms.get(roomId)!;
  let myRole: 'player1' | 'player2' | 'spectator' = 'spectator';
  let isNewSpectator = false;

  if (!session.state.players.player1) {
    myRole = 'player1';
    session.state.players.player1 = { id: socketId, nickname, x: 4, y: 8, wallsLeft: 10, targetRow: 0 };
  } else if (!session.state.players.player2) {
    myRole = 'player2';
    session.state.players.player2 = { id: socketId, nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
    session.state.status = 'playing';
  } else {
    myRole = 'spectator';
    session.state.spectators.push(nickname);
    isNewSpectator = true; // 새로운 관전자가 접속함
  }

  session.sockets.set(socketId, clientSocket);
  clientSocket.send(JSON.stringify({ type: 'INIT_ROLE', role: myRole, gameState: session.state }));

  const broadcast = (msg: object) => {
    const raw = JSON.stringify(msg);
    session.sockets.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    });
  };

  // 일반 상태 업데이트 전파
  broadcast({ type: 'GAME_STATE_UPDATE', gameState: session.state });

  // 🔔 [추가] 새로운 관전자 입장 시 토스트 팝업 이벤트를 방 전체에 전파
  if (isNewSpectator) {
    broadcast({ 
      type: 'SPECTATOR_JOINED', 
      nickname: nickname,
      gameState: session.state 
    });
  }

  clientSocket.on('message', (message: string) => {
    const data = JSON.parse(message);
    const state = session.state;

    if (myRole === 'spectator' || state.status !== 'playing' || state.turn !== myRole) return;

    const activePlayer = state.players[myRole]!;

    if (data.type === 'MOVE_PIECE') {
      const { x, y } = data.payload;
      activePlayer.x = x;
      activePlayer.y = y;
      if (y === activePlayer.targetRow) {
        state.status = 'finished';
        state.winner = myRole;
      } else {
        state.turn = state.turn === 'player1' ? 'player2' : 'player1';
      }
      broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
    }

    if (data.type === 'PLACE_WALL') {
      const { x, y, orientation } = data.payload;
      state.walls.push({ x, y, orientation });
      activePlayer.wallsLeft -= 1;
      state.turn = state.turn === 'player1' ? 'player2' : 'player1';
      broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
    }
  });

  clientSocket.on('close', () => {
    session.sockets.delete(socketId);
    const state = session.state;

    if (myRole === 'spectator') {
      state.spectators = state.spectators.filter(name => name !== nickname);
      broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
    } else {
      // 🔔 [추가] 플레이어(player1 또는 player2)가 나가거나 새로고침을 누른 경우
      const leavingPlayerName = state.players[myRole]?.nickname || '플레이어';

      if (myRole === 'player1') state.players.player1 = null;
      if (myRole === 'player2') state.players.player2 = null;

      // 방에 아무도 없으면 메모리 맵에서 완전히 삭제
      if (!state.players.player1 && !state.players.player2) {
        rooms.delete(roomId);
      } else {
        // 한 명이라도 남아있다면, 게임판을 "태초마을" 상태로 초기화 (Reset)
        state.status = 'waiting';
        state.walls = [];
        state.turn = 'player1';
        state.winner = null;

        // 남아있는 플레이어들의 보드 정보 초기화
        if (state.players.player1) {
          state.players.player1.x = 4;
          state.players.player1.y = 8;
          state.players.player1.wallsLeft = 10;
        }
        if (state.players.player2) {
          state.players.player2.x = 4;
          state.players.player2.y = 0;
          state.players.player2.wallsLeft = 10;
        }

        // ⚡ 방 안의 생존자들에게 "누군가의 새로고침으로 게임이 강제 리셋되었다"는 패킷 송신
        broadcast({ 
          type: 'GAME_RESET', 
          message: `⚠️ ${leavingPlayerName}님이 새로고침(또는 퇴장)하여 게임이 처음부터 재시작됩니다.`,
          gameState: state 
        });
      }
    }
  });
});

console.log('🚀 실시간 게임 소켓 브릿지 서버가 3001번 포트에서 가동 중입니다.');
server.listen(3001);
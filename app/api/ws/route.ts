// app/api/ws/route.ts
import { GameState, Player, Wall } from '@/types/game';
import { getValidMoves, canPlaceWall } from '@/lib/gameEngine';

// 서버 내부에서 모든 방의 실시간 상태와 소켓 커넥션을 관리하는 인메모리 저장소
interface RoomSession {
  state: GameState;
  sockets: Map<string, WebSocket>; // socketId -> WebSocket
}

const rooms = new Map<string, RoomSession>();

export async function GET(request: Request) {
  // @ts-ignore - Vercel Serverless WebSockets 환경에서 소켓 추출
  const { socket: clientSocket } = request;
  if (!clientSocket) {
    return new Response('웹소켓 연결만 허용되는 라우트입니다.', { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const roomId = searchParams.get('roomId')?.toLowerCase() || 'lobby';
  const nickname = searchParams.get('nickname') || '익명';
  const socketId = Math.random().toString(36).substring(2, 9);

  // 1. 방이 없다면 새롭게 게임 세션 초기화
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      state: {
        roomId,
        status: 'waiting',
        players: { player1: null, player2: null },
        spectators: [],
        walls: [],
        turn: 'player1',
        winner: null,
      },
      sockets: new Map(),
    });
  }

  const session = rooms.get(roomId)!;
  let myRole: 'player1' | 'player2' | 'spectator' = 'spectator';

  // 2. 접속한 유저에게 역할 분담 (빈 자리가 있으면 플레이어, 없으면 관전자)
  if (!session.state.players.player1) {
    myRole = 'player1';
    session.state.players.player1 = { id: socketId, nickname, x: 4, y: 8, wallsLeft: 10, targetRow: 0 };
  } else if (!session.state.players.player2) {
    myRole = 'player2';
    session.state.players.player2 = { id: socketId, nickname, x: 4, y: 0, wallsLeft: 10, targetRow: 8 };
    session.state.status = 'playing'; // 2명이 차면 즉시 게임 스타트
  } else {
    myRole = 'spectator';
    session.state.spectators.push(nickname);
  }

  // 소켓 등록 및 클라이언트에게 최초 역할/상태 전달
  session.sockets.set(socketId, clientSocket);
  clientSocket.send(JSON.stringify({ type: 'INIT_ROLE', role: myRole, gameState: session.state }));

  // 전역 브로드캐스트 함수
  const broadcast = (msg: object) => {
    const raw = JSON.stringify(msg);
    session.sockets.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    });
  };

  // 입장 소식 전파
  broadcast({ type: 'GAME_STATE_UPDATE', gameState: session.state });

  // 3. 클라이언트 통신 리스너 정의
  clientSocket.onmessage = (event: any) => {
    const data = JSON.parse(event.data);
    const state = session.state;

    // 플레이어가 아니고 관전자라면 조작 원천 차단
    if (myRole === 'spectator' || state.status !== 'playing') return;
    // 내 턴이 아니면 차단
    if (state.turn !== myRole) return;

    const activePlayer = state.players[myRole]!;
    const opponent = state.players[myRole === 'player1' ? 'player2' : 'player1']!;

    if (data.type === 'MOVE_PIECE') {
      const { x, y } = data.payload;
      const validMoves = getValidMoves(activePlayer, opponent, state.walls);
      const isLegal = validMoves.some(([mx, my]) => mx === x && my === y);

      if (isLegal) {
        activePlayer.x = x;
        activePlayer.y = y;

        // 승리 조건 검사
        if (y === activePlayer.targetRow) {
          state.status = 'finished';
          state.winner = myRole;
        } else {
          state.turn = state.turn === 'player1' ? 'player2' : 'player1';
        }
        broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
      }
    }

    if (data.type === 'PLACE_WALL') {
      const { x, y, orientation } = data.payload;
      const newWall: Wall = { x, y, orientation };

      if (activePlayer.wallsLeft > 0 && canPlaceWall(newWall, state)) {
        state.walls.push(newWall);
        activePlayer.wallsLeft -= 1;
        state.turn = state.turn === 'player1' ? 'player2' : 'player1';
        broadcast({ type: 'GAME_STATE_UPDATE', gameState: state });
      }
    }
  };

  // 4. 유저 나갔을 때 소켓 클린업 처리
  clientSocket.onclose = () => {
    session.sockets.delete(socketId);
    
    // 탈주한 유저가 플레이어라면 방 폭파 및 초기화
    if (myRole === 'player1') session.state.players.player1 = null;
    if (myRole === 'player2') session.state.players.player2 = null;
    if (myRole === 'spectator') {
      session.state.spectators = session.state.spectators.filter(name => name !== nickname);
    }

    if (!session.state.players.player1 && !session.state.players.player2) {
      rooms.delete(roomId); // 아무도 없으면 메모리 해제
    } else {
      session.state.status = 'waiting';
      broadcast({ type: 'GAME_STATE_UPDATE', gameState: session.state });
    }
  };

  return new Response(null, { status: 101 }); // Switching Protocols
}
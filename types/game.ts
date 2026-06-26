// types/game.ts

export type PlayerRole = 'player1' | 'player2' | 'spectator';

export interface Player {
  id: string;
  nickname: string;
  x: number;
  y: number;
  wallsLeft: number;
  targetRow: number; // 승리하기 위해 도달해야 하는 반대편 행 (0 또는 8)
}

export interface Wall {
  x: number; // 벽이 시작하는 기준 좌표 (0 ~ 7)
  y: number; // 벽이 시작하는 기준 좌표 (0 ~ 7)
  orientation: 'horizontal' | 'vertical';
}

export interface GameState {
  roomId: string;
  status: 'waiting' | 'playing' | 'finished';
  players: {
    player1: Player | null;
    player2: Player | null;
  };
  spectators: string[]; // 관전자들의 ID 또는 닉네임 리스트
  walls: Wall[];
  turn: 'player1' | 'player2';
  winner: PlayerRole | null;
}

// 🔔 [추가] 프론트엔드 화면에 띄울 실시간 토스트 알림을 위한 타입
export interface ToastMessage {
  id: string;
  text: string;
  type: 'info' | 'warn' | 'success';
}

// ⚡ [추가] 백엔드가 프론트엔드로 보내는 실시간 이벤트 패킷들의 타입 정의
export type ServerMessageType = 
  | 'INIT_ROLE'           // 최초 접속 시 내 역할 부여
  | 'GAME_STATE_UPDATE'   // 게임 보드판 실시간 동기화
  | 'SPECTATOR_JOINED'    // 관전자 입장 이벤트 (토스트용)
  | 'GAME_RESET'          // 참여자 새로고침에 의한 강제 리셋 이벤트 (토스트용)
  | 'ERROR';              // 비정상적인 접근 또는 에러
// lib/gameEngine.ts

import { Player, Wall, GameState } from '@/types/game';

/**
 * 1. 두 칸 사이에 벽이 가로막고 있는지 확인하는 함수
 */
export function isWallBlocking(
  x1: number, y1: number,
  x2: number, y2: number,
  walls: Wall[]
): boolean {
  // 상하 이동인 경우
  if (x1 === x2) {
    const minY = Math.min(y1, y2);
    // 가로벽(horizontal)이 막고 있는지 확인
    return walls.some(w => w.orientation === 'horizontal' && w.y === minY && (w.x === x1 || w.x === x1 - 1));
  }
  // 좌우 이동인 경우
  if (y1 === y2) {
    const minX = Math.min(x1, x2);
    // 세로벽(vertical)이 막고 있는지 확인
    return walls.some(w => w.orientation === 'vertical' && w.x === minX && (w.y === y1 || w.y === y1 - 1));
  }
  return false;
}

/**
 * 2. 특정 플레이어가 자신의 목적지(targetRow)에 도달할 수 있는 유효한 경로가 있는지 확인 (BFS)
 */
export function hasValidPath(
  player: Player,
  walls: Wall[],
  boardSize = 9
): boolean {
  const queue: Array<[number, number]> = [[player.x, player.y]];
  const visited = new Set<string>([`${player.x},${player.y}`]);
  const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // 좌, 우, 위, 아래

  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;

    // 승리 조건인 targetRow에 도달하면 탈출 경로가 존재함!
    if (cy === player.targetRow) return true;

    for (const [dx, dy] of directions) {
      const nx = cx + dx;
      const ny = cy + dy;

      // 보드판 범위 내인지 확인
      if (nx >= 0 && nx < boardSize && ny >= 0 && ny < boardSize) {
        const posKey = `${nx},${ny}`;
        
        if (!visited.has(posKey)) {
          // 이동하는 경로 상에 벽이 없는지 검증
          if (!isWallBlocking(cx, cy, nx, ny, walls)) {
            visited.add(posKey);
            queue.push([nx, ny]);
          }
        }
      }
    }
  }
  return false; // 목적지까지 갈 수 있는 길이 완벽히 막힘
}

/**
 * 3. 새로운 벽을 설치할 수 있는지 모든 규칙을 검증하는 함수
 */
export function canPlaceWall(
  newWall: Wall,
  gameState: GameState
): boolean {
  const { player1, player2 } = gameState.players;
  if (!player1 || !player2) return false;

  // 규칙 A: 벽의 설치 범위 초과 검사 (0 ~ 7 사이여야 함)
  if (newWall.x < 0 || newWall.x > 7 || newWall.y < 0 || newWall.y > 7) return false;

  // 규칙 B: 이미 완전히 겹치거나 교차하는 벽이 있는지 검사
  for (const w of gameState.walls) {
    if (w.x === newWall.x && w.y === newWall.y) {
      // 완전히 같은 자리에 동일한 방향이거나 정중앙에서 교차하는 경우 금지
      if (w.orientation === newWall.orientation || true) return false; 
    }
    // 인접하여 한 칸 겹치는 가로벽/세로벽 예외 처리
    if (newWall.orientation === 'horizontal' && w.orientation === 'horizontal' && w.y === newWall.y && Math.abs(w.x - newWall.x) === 1) return false;
    if (newWall.orientation === 'vertical' && w.orientation === 'vertical' && w.x === newWall.x && Math.abs(w.y - newWall.y) === 1) return false;
  }

  // 규칙 C (가장 중요): 이 벽을 놓았을 때 '누구 한 명이라도' 길이 완전히 막히는지 가상 테스트
  const virtualWalls = [...gameState.walls, newWall];
  if (!hasValidPath(player1, virtualWalls) || !hasValidPath(player2, virtualWalls)) {
    return false; // 한 명이라도 갇히게 된다면 이 벽은 놓을 수 없음!
  }

  return true;
}

/**
 * 4. 현재 턴인 플레이어가 해당 칸으로 이동 가능한지 검증하는 함수 (상하좌우 및 말 뛰어넘기 고려)
 */
export function getValidMoves(
  activePlayer: Player,
  opponent: Player,
  walls: Wall[]
): Array<[number, number]> {
  const moves: Array<[number, number]> = [];
  const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  for (const [dx, dy] of directions) {
    const nx = activePlayer.x + dx;
    const ny = activePlayer.y + dy;

    // 보드 범위 안이고 벽으로 막혀있지 않은 경우
    if (nx >= 0 && nx < 9 && ny >= 0 && ny < 9 && !isWallBlocking(activePlayer.x, activePlayer.y, nx, ny, walls)) {
      
      // 만약 이동하려는 칸에 상대방 말이 있다면? (말 뛰어넘기 규칙)
      if (nx === opponent.x && ny === opponent.y) {
        const jumpX = nx + dx;
        const jumpY = ny + dy;

        // 상대방 뒤쪽에 벽이 없다면 일직선으로 뛰어넘기
        if (jumpX >= 0 && jumpX < 9 && jumpY >= 0 && jumpY < 9 && !isWallBlocking(nx, ny, jumpX, jumpY, walls)) {
          moves.push([jumpX, jumpY]);
        } else {
          // 상대방 뒤가 벽이나 보드 끝으로 막혀있다면 대각선으로 꺾어서 이동 가능 여부 체크
          const 만약가로이동 = dx !== 0;
          const sideDirs = 만약가로이동 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
          for (const [sdx, sdy] of sideDirs) {
            const sx = nx + sdx;
            const sy = ny + sdy;
            if (sx >= 0 && sx < 9 && sy >= 0 && sy < 9 && !isWallBlocking(nx, ny, sx, sy, walls)) {
              moves.push([sx, sy]);
            }
          }
        }
      } else {
        // 일반적인 빈 칸 이동
        moves.push([nx, ny]);
      }
    }
  }

  return moves;
}
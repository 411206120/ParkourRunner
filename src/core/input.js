// 鍵盤與觸控輸入：把「按鍵邊緣（剛按下）」與「持續按住」分開。
// 操作只有三顆鍵：
//   ↑（或 W）＝翻上天花板倒立跑
//   ↓（或 S）＝回到地面並壓扁
//   Space＝跳躍（長按更高；地面往上跳、天花板往地板方向彈開）
const JUMP_CODES = ['Space'];
const UP_CODES = ['ArrowUp', 'KeyW'];
const DOWN_CODES = ['ArrowDown', 'KeyS'];

export function createInput(target = window) {
  const held = new Set();
  let jumpPressed = false;
  let upPressed = false;
  let downPressed = false;
  let virtualJumpHeld = false;

  const onKeyDown = (e) => {
    const isJump = JUMP_CODES.includes(e.code);
    const isUp = UP_CODES.includes(e.code);
    const isDown = DOWN_CODES.includes(e.code);
    if (!isJump && !isUp && !isDown) return;
    // 避免空白鍵／方向鍵捲動頁面，或觸發目前聚焦按鈕的預設點擊
    e.preventDefault();
    if (e.repeat) return;
    if (isJump) jumpPressed = true;
    if (isUp) upPressed = true;
    if (isDown) downPressed = true;
    held.add(e.code);
  };

  const onKeyUp = (e) => {
    held.delete(e.code);
  };

  const onBlur = () => {
    held.clear();
    virtualJumpHeld = false;
  };

  target.addEventListener('keydown', onKeyDown, { passive: false });
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  return {
    // 每幀呼叫一次：回傳這幀的控制狀態，並清除「剛按下」的邊緣。
    consume() {
      const jumpHeld = virtualJumpHeld || JUMP_CODES.some((code) => held.has(code));
      const controls = { jumpPressed, jumpHeld, upPressed, downPressed };
      jumpPressed = false;
      upPressed = false;
      downPressed = false;
      return controls;
    },

    // 觸控按鈕使用
    jumpDown() {
      jumpPressed = true;
      virtualJumpHeld = true;
    },
    jumpUp() {
      virtualJumpHeld = false;
    },
    upDown() {
      upPressed = true;
    },
    downDown() {
      downPressed = true;
    },

    reset() {
      held.clear();
      jumpPressed = false;
      upPressed = false;
      downPressed = false;
      virtualJumpHeld = false;
    },

    destroy() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}

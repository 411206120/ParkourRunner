import { CEILING_Y, GROUND_Y, PLAYER, POWERUP } from '../config.js';

// 玩家物理與狀態（純邏輯，不碰 canvas / DOM，可在 Node 測試）。
// 座標：x 是碰撞箱左緣、y 是「腳底」位置。
// - 地面車道（lane = 'ground'）：腳底站在 GROUND_Y = 600，可「壓扁」（flat，高 30px）。
// - 天花板車道（lane = 'ceiling'）：腳底貼在 CEILING_Y = 80，身體倒立往下懸掛；
//   按跳躍會往地板方向彈開，再由反向重力吸回天花板。
export class Player {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = PLAYER.x;
    this.lane = 'ground'; // 'ground' | 'ceiling'
    this.flat = false; // 是否壓扁（只在地面車道有效）
    this.y = GROUND_Y;
    this.vy = 0;
    this.onGround = true; // 是否貼在目前車道的表面上（地面或天花板）
    this.jumpsUsed = 0; // 0 = 尚未跳、1 = 已一段跳、2 = 已二段跳
    this.coyote = PLAYER.coyoteTime;
    this.buffer = 0;
    this.flipCooldown = 0; // 上／下切換車道的冷卻
    this.shield = false;
    this.invincible = 0;
    this.magnet = 0;
    this.star = 0;
    this.slow = 0;
    this.spring = 0; // 彈簧鞋剩餘秒數（> 0 時多一次空中跳）
    this.double = 0; // 雙倍金幣剩餘秒數（> 0 時每枚金幣算 2 枚）
    this.dash = 0; // 衝刺暴走剩餘秒數（> 0 時無敵向前衝、撞碎一般障礙）
    this.feather = false; // 不死鳥之羽：持有時，下一次致命一擊會消耗羽毛原地重生
    this.alive = true;
    return this;
  }

  get height() {
    return this.lane === 'ground' && this.flat ? PLAYER.flatHeight : PLAYER.height;
  }

  get width() {
    return PLAYER.width;
  }

  // 碰撞箱比實際外觀略小，讓操作手感更寬容。
  // 地面車道：身體在腳底上方；天花板車道：身體在腳底下方（倒立懸掛）。
  get hitbox() {
    const w = 34;
    const h = this.height - 4;
    const x = this.x + (PLAYER.width - w) / 2;
    if (this.lane === 'ceiling') {
      return { x, y: this.y + 4, w, h };
    }
    return { x, y: this.y - this.height + 4, w, h };
  }

  get heightAboveGround() {
    return GROUND_Y - this.y;
  }

  // 回傳事件字串陣列：flipCeiling / flatten / jump / doubleJump / land
  update(dt, controls = {}) {
    const events = [];
    const jumpPressed = controls.jumpPressed === true;
    const jumpHeld = controls.jumpHeld === true;
    const upPressed = controls.upPressed === true;
    const downPressed = controls.downPressed === true;

    if (dt <= 0) return events;

    if (this.invincible > 0) this.invincible = Math.max(0, this.invincible - dt);
    if (this.magnet > 0) this.magnet = Math.max(0, this.magnet - dt);
    if (this.star > 0) this.star = Math.max(0, this.star - dt);
    if (this.slow > 0) this.slow = Math.max(0, this.slow - dt);
    if (this.spring > 0) this.spring = Math.max(0, this.spring - dt);
    if (this.double > 0) this.double = Math.max(0, this.double - dt);
    if (this.dash > 0) this.dash = Math.max(0, this.dash - dt);
    if (this.flipCooldown > 0) this.flipCooldown = Math.max(0, this.flipCooldown - dt);

    // 車道／姿態切換：↑ 翻上天花板、↓ 壓扁在地面（共用 0.22 秒冷卻）
    if (this.flipCooldown <= 0) {
      if (upPressed && (this.lane === 'ground' || !this.onGround)) {
        // 地面（含壓扁、跳躍中）→ 天花板；或天花板跳躍中再按 ↑ 直接吸附回天花板
        this.lane = 'ceiling';
        this.flat = false;
        this.y = CEILING_Y;
        this.vy = 0;
        this.onGround = true;
        this.jumpsUsed = 0;
        this.coyote = PLAYER.coyoteTime;
        this.buffer = 0;
        this.flipCooldown = PLAYER.flipCooldown;
        events.push('flipCeiling');
      } else if (downPressed && (this.lane === 'ceiling' || !this.flat)) {
        // 天花板（含跳躍中）或地面站立／跳躍中 → 落地並壓扁
        this.lane = 'ground';
        this.flat = true;
        this.y = GROUND_Y;
        this.vy = 0;
        this.onGround = true;
        this.jumpsUsed = 0;
        this.coyote = PLAYER.coyoteTime;
        this.buffer = 0;
        this.flipCooldown = PLAYER.flipCooldown;
        events.push('flatten');
      }
    }

    // 土狼時間與跳躍緩衝
    if (this.onGround) {
      this.coyote = PLAYER.coyoteTime;
      this.jumpsUsed = 0;
    } else {
      this.coyote = Math.max(0, this.coyote - dt);
    }
    if (jumpPressed) this.buffer = PLAYER.jumpBufferTime;
    else this.buffer = Math.max(0, this.buffer - dt);

    // 跳躍：方向永遠是「遠離目前表面」——地面往上、天花板往地板方向
    if (this.buffer > 0) {
      const isCeiling = this.lane === 'ceiling';
      if (this.coyote > 0 && this.jumpsUsed === 0) {
        if (!isCeiling) this.flat = false; // 壓扁狀態按跳會先站起來
        this.vy = isCeiling ? -PLAYER.jumpVelocity : PLAYER.jumpVelocity;
        this.jumpsUsed = 1;
        this.onGround = false;
        this.coyote = 0;
        this.buffer = 0;
        events.push('jump');
      } else if (!this.onGround && this.jumpsUsed >= 1 && this.jumpsUsed < (this.spring > 0 ? 3 : 2)) {
        // 一般：空中只能再跳一次（二段跳，jumpsUsed 1 → 2）；
        // 彈簧鞋生效時：空中可再跳兩次（二段跳 1 → 2、三段跳 2 → 3），落地或吸附表面後重置。
        this.vy = isCeiling ? -PLAYER.doubleJumpVelocity : PLAYER.doubleJumpVelocity;
        this.jumpsUsed += 1;
        this.buffer = 0;
        events.push('doubleJump');
      } else if (this.onGround) {
        this.buffer = 0;
      }
    }

    // 放開跳躍鍵 → 截斷「遠離表面」的速度（短按小跳、長按大跳）
    if (!jumpHeld) {
      if (this.lane === 'ground') {
        if (this.vy < PLAYER.jumpCutVelocity) this.vy = PLAYER.jumpCutVelocity;
      } else if (this.vy > -PLAYER.jumpCutVelocity) {
        this.vy = -PLAYER.jumpCutVelocity;
      }
    }

    // 重力與吸附到表面
    if (!this.onGround) {
      const gravityDir = this.lane === 'ground' ? 1 : -1;
      this.vy = Math.max(
        -PLAYER.maxFallSpeed,
        Math.min(PLAYER.maxFallSpeed, this.vy + PLAYER.gravity * gravityDir * dt),
      );
      this.y += this.vy * dt;
      if (this.lane === 'ground') {
        if (this.y >= GROUND_Y) {
          this.y = GROUND_Y;
          this.vy = 0;
          this.onGround = true;
          this.jumpsUsed = 0;
          this.coyote = PLAYER.coyoteTime;
          events.push('land');
        }
      } else if (this.y <= CEILING_Y) {
        this.y = CEILING_Y;
        this.vy = 0;
        this.onGround = true;
        this.jumpsUsed = 0;
        this.coyote = PLAYER.coyoteTime;
        events.push('land');
      }
    }

    return events;
  }

  // 被障礙物／地形危害擊中：無敵星／衝刺暴走／無敵時間內免疫；
  // 有護盾先破盾 → 有「不死鳥之羽」則消耗羽毛原地重生（'phoenix'）→ 否則死亡。
  takeHit() {
    if (this.star > 0 || this.dash > 0 || this.invincible > 0) return 'ignored';
    if (this.shield) {
      this.shield = false;
      this.invincible = PLAYER.invincibleTime;
      return 'shieldBreak';
    }
    if (this.feather) {
      this.feather = false;
      this.alive = true;
      this.invincible = POWERUP.feather.invincible;
      return 'phoenix';
    }
    this.alive = false;
    return 'dead';
  }

  // 給測試與 AI 示範用：單次完整跳躍可離地的高度。
  static maxJumpHeight() {
    return (PLAYER.jumpVelocity * PLAYER.jumpVelocity) / (2 * PLAYER.gravity);
  }

  static maxDoubleJumpHeight() {
    return (
      Player.maxJumpHeight() +
      (PLAYER.doubleJumpVelocity * PLAYER.doubleJumpVelocity) / (2 * PLAYER.gravity)
    );
  }
}

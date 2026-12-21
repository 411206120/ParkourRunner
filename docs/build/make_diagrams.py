# -*- coding: utf-8 -*-
"""以 Pillow 繪製文件與簡報用的架構圖／流程圖（霓虹風格、高解析度）。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "docs" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

FONT_REG = r"C:\Windows\Fonts\msjh.ttc"
FONT_BOLD = r"C:\Windows\Fonts\msjhbd.ttc"
FONT_MONO = r"C:\Windows\Fonts\consola.ttf"

BG = (10, 9, 34)
PANEL = (18, 16, 48)
PANEL2 = (25, 22, 64)
WHITE = (243, 246, 255)
MUTED = (160, 170, 214)
CYAN = (92, 246, 255)
PINK = (255, 79, 216)
YELLOW = (255, 230, 109)
GREEN = (109, 255, 207)
VIOLET = (143, 139, 255)
RED = (255, 90, 120)


def font(size, bold=False, mono=False):
    path = FONT_MONO if mono else (FONT_BOLD if bold else FONT_REG)
    return ImageFont.truetype(path, size)


def text(draw, xy, s, f, fill=WHITE, anchor="la"):
    draw.text(xy, s, font=f, fill=fill, anchor=anchor)


def rounded(draw, box, radius, fill=None, outline=None, width=2):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def arrow_right(draw, x1, x2, y, color, width=7, head=18):
    draw.line([(x1, y), (x2 - head, y)], fill=color, width=width)
    draw.polygon([(x2, y), (x2 - head, y - head * 0.72), (x2 - head, y + head * 0.72)], fill=color)


def glow(img, cx, cy, radius, color, alpha=40):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for i in range(6, 0, -1):
        r = int(radius * i / 6)
        a = int(alpha * (1 - i / 7) / 2)
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color + (a,))
    img.alpha_composite(layer)


# ============================================================ 系統架構圖
def make_architecture():
    W, H = 2000, 1000
    img = Image.new("RGBA", (W, H), BG + (255,))
    glow(img, 260, 160, 420, CYAN, 70)
    glow(img, 1760, 820, 460, PINK, 70)
    draw = ImageDraw.Draw(img)

    text(draw, (70, 44), "霓虹跑酷 NEON RUNNER｜系統架構", font(48, True), WHITE)
    text(draw, (72, 112), "模擬與渲染分離：遊戲規則不依賴 DOM / Canvas，可直接在 Node.js 中用固定步長測試",
         font(25), MUTED)

    col_w = 430
    gap = 53
    xs = [70 + i * (col_w + gap) for i in range(4)]
    top = 176
    bottom = 842

    columns = [
        ("① 輸入層", CYAN, [
            ("鍵盤事件", ["Space：跳躍（長按更高）", "↑ / W：翻上天花板倒立", "↓ / S：落地壓扁"], CYAN),
            ("觸控按鈕", ["跳躍：按住可跳更高", "↑ 天花板／↓ 壓扁：點一下"], CYAN),
            ("input.js", ["區分「剛按下」與「按住」", "consume() 每幀回傳 controls"], WHITE),
        ]),
        ("② 模擬層（純邏輯）", VIOLET, [
            ("World", ["狀態機・商店升級・復活・六區切換", "火山岩漿／雷雲帶電・碰撞・狂熱・險過", "八種道具・計分・加分・動態機關", "4 種環境陷阱・40 種圖樣・公平性"], VIOLET),
            ("Player", ["跳躍・二段跳・彈簧鞋三段跳", "天花板倒立・壓扁・護盾・衝刺暴走"], VIOLET),
            ("Spawner", ["40 種圖樣・18 種障礙・分區專屬", "權重抽樣・8 種道具・稀有化間隔"], VIOLET),
            ("config.js", ["所有可調參數集中管理"], YELLOW),
        ]),
        ("③ 事件 Events", PINK, [
            ("World.update() 回傳", ["jump  doubleJump  flipCeiling  flatten  land", "coin  combo  fever  graze  dash", "shield  magnet  star  slow  spring", "double  smash  shieldBreak  revive", "feather  phoenix  lava  storm  hit  zone"], PINK),
            ("main.js 分派", ["音效播放・粒子・飄浮文字", "更新 HUD・極限地形提示橫幅", "結算存檔・商店購買・復活扣款"], PINK),
            ("為什麼要事件？", ["邏輯層不直接碰音效與畫面", "測試可檢查事件型別與順序"], YELLOW),
        ]),
        ("④ 表現與儲存", GREEN, [
            ("Renderer", ["六區背景＋天花板＋岩漿／雷雲", "18 種障礙・八種道具與光環", "飄浮文字・衝刺尾流・特效粒子"], GREEN),
            ("Audio", ["Web Audio 即時合成", "29 種音效＋背景音樂"], GREEN),
            ("UI / DOM", ["HUD 道具倒數・不死鳥徽章・提示", "選單・商店・暫停・結算復活"], GREEN),
            ("Storage", ["localStorage：錢包與升級", "壞資料清洗・無痕模式退回記憶體"], GREEN),
        ]),
    ]

    for x, (heading, color, boxes) in zip(xs, columns):
        # 面板
        rounded(draw, (x, top, x + col_w, bottom), 26, fill=PANEL, outline=color, width=2)
        # 欄標題
        draw.rounded_rectangle((x + 22, top + 18, x + col_w - 22, top + 70), radius=26, fill=color)
        text(draw, (x + col_w / 2, top + 44), heading, font(26, True), (10, 9, 34), anchor="mm")

        # 堆疊方塊
        y = top + 86
        for title, lines, bcolor in boxes:
            box_h = 66 + len(lines) * 27
            bx0, bx1 = x + 22, x + col_w - 22
            draw.rounded_rectangle((bx0, y, bx1, y + box_h), radius=16, fill=PANEL2, outline=bcolor, width=2)
            # 左側色條
            draw.rounded_rectangle((bx0, y, bx0 + 9, y + box_h), radius=4, fill=bcolor)
            text(draw, (bx0 + 26, y + 10), title, font(24, True), bcolor if bcolor != WHITE else WHITE)
            for i, line in enumerate(lines):
                text(draw, (bx0 + 26, y + 44 + i * 27), line, font(19), (214, 220, 245))
            y += box_h + 12

    # 箭頭
    ay = 500
    for i in range(3):
        x1 = xs[i] + col_w + 7
        x2 = xs[i + 1] - 7
        arrow_right(draw, x1, x2, ay, (200, 205, 240), width=6, head=15)

    # 底部主迴圈
    band_y = 866
    rounded(draw, (70, band_y, W - 70, band_y + 102), 20, fill=(15, 13, 42), outline=(80, 84, 150), width=2)
    text(draw, (100, band_y + 16), "主迴圈（main.js）", font(22, True), YELLOW)
    text(draw, (100, band_y + 54),
         "requestAnimationFrame → input.consume() → World.update(dt, controls) → 事件分派 → Renderer.render(world, dt)",
         font(22, False), WHITE)
    text(draw, (W - 100, band_y + 16), "dt 上限 1/30 秒　｜　分頁隱藏自動暫停　｜　零外部資源",
         font(19), MUTED, anchor="ra")

    out = ASSETS / "architecture.png"
    img.convert("RGB").save(out, "PNG", optimize=True)
    print("saved", out)


# ============================================================ 開發流程圖
def make_flow():
    W, H = 2000, 560
    img = Image.new("RGBA", (W, H), BG + (255,))
    glow(img, 300, 120, 420, CYAN, 70)
    glow(img, 1700, 460, 460, PINK, 70)
    draw = ImageDraw.Draw(img)

    text(draw, (70, 40), "開發流程：提案 → 實作 → 驗證 → 佈署", font(44, True), WHITE)
    text(draw, (72, 104), "以 Vibe Coding 反覆迭代：提案 → 實作 → 驗證 → 佈署，並依使用者回饋改版八次", font(24), MUTED)

    stages = [
        ("01", "提案", CYAN, ["主題發想・需求與範圍", "使用者回饋與風險分析", "產出：企劃書、架構圖"]),
        ("02", "實作", VIOLET, ["Vibe Coding 迭代開發", "六區・火山雷雲・八道具・商店復活", "產出：原始碼、畫面"]),
        ("03", "驗證", YELLOW, ["121 個自動測試", "公平性物理模擬・壓力模擬", "瀏覽器實測與截圖"]),
        ("04", "佈署", GREEN, ["npm run build → dist/", "GitHub Pages / Netlify", "產出：公開網址"]),
    ]
    card_w, card_gap = 420, 60
    x0, y0, y1 = 70, 178, 420
    for i, (num, title, color, lines) in enumerate(stages):
        x = x0 + i * (card_w + card_gap)
        rounded(draw, (x, y0, x + card_w, y1), 24, fill=PANEL, outline=color, width=3)
        draw.ellipse((x + 24, y0 + 24, x + 96, y0 + 96), fill=color)
        text(draw, (x + 60, y0 + 60), num, font(30, True), (10, 9, 34), anchor="mm")
        text(draw, (x + 114, y0 + 56), title, font(38, True), WHITE, anchor="lm")
        for j, line in enumerate(lines):
            text(draw, (x + 28, y0 + 126 + j * 36), line, font(23), (214, 220, 245))
        if i < 3:
            ax1 = x + card_w + 8
            ax2 = x + card_w + card_gap - 8
            arrow_right(draw, ax1, ax2, (y0 + y1) // 2, (210, 214, 245), width=7, head=17)

    # 回饋循環
    by = 468
    draw.line([(1840, y1 + 8), (1840, by), (230, by), (230, y1 + 8)], fill=PINK, width=5)
    arrow_up = [(230, y1 + 6), (217, y1 + 26), (243, y1 + 26)]
    draw.polygon(arrow_up, fill=PINK)
    draw.rounded_rectangle((700, by - 24, 1300, by + 24), radius=24, fill=BG)
    text(draw, (1000, by), "實測發現問題 → 修正 → 再驗證（迭代循環）", font(23, True), PINK, anchor="mm")

    out = ASSETS / "flow.png"
    img.convert("RGB").save(out, "PNG", optimize=True)
    print("saved", out)


# ============================================================ 速度曲線圖
def make_speed_curve():
    W, H = 1600, 840
    img = Image.new("RGBA", (W, H), (15, 13, 46, 255))
    glow(img, 1300, 120, 420, CYAN, 55)
    draw = ImageDraw.Draw(img)

    text(draw, (70, 38), "速度曲線：v = 500 + 280 × d，最高 780 px/s", font(40, True), WHITE)
    text(draw, (70, 96), "速度只溫和提升（d = 距離 ÷ 18,000，1,800 公尺封頂）；障礙難度 d 另計：3,600 公尺才到 1", font(23), MUTED)

    left, right, top, bottom = 150, 1510, 190, 660
    vmin, vmax, dmax = 400, 900, 18000

    def px(dist):
        return left + (right - left) * dist / dmax

    def py(v):
        return bottom - (bottom - top) * (v - vmin) / (vmax - vmin)

    # 面積（先畫在半透明圖層再疊合，才會有半透明效果）
    pts = []
    for i in range(261):
        dist = 18000 * i / 260
        d = min(dist / 18000, 1)
        v = min(780, 500 + 280 * d)
        pts.append((px(dist), py(v)))
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.polygon(pts + [(right, bottom), (left, bottom)], fill=(92, 246, 255, 42))
    img.alpha_composite(overlay)
    draw = ImageDraw.Draw(img)

    # 網格與刻度
    for v in (400, 500, 600, 700, 800, 900):
        y = py(v)
        draw.line([(left, y), (right, y)], fill=(52, 48, 110), width=2)
        text(draw, (left - 18, y), f"{v}", font(24), MUTED, anchor="rm")
    for dist, dlab in ((0, "0"), (4500, "0.25"), (9000, "0.50"), (13500, "0.75"), (18000, "1.00")):
        x = px(dist)
        draw.line([(x, top), (x, bottom)], fill=(42, 40, 92), width=2)
        label = "0" if dist == 0 else f"{dist:,}px"
        anchor = "ra" if dist == dmax else ("la" if dist == 0 else "ma")
        tx = x + 10 if dist == 0 else (x + 10 if dist == dmax else x)
        text(draw, (tx, bottom + 16), label, font(23), (200, 208, 240), anchor=anchor)
        text(draw, (tx, bottom + 50), f"d = {dlab}（{dist // 10:,} m）", font(21), MUTED, anchor=anchor)

    # 曲線
    draw.line(pts, fill=CYAN, width=8, joint="curve")

    # 標記點與數值
    for dist, spd in ((0, 500), (4500, 570), (9000, 640), (13500, 710), (18000, 780)):
        x, y = px(dist), py(spd)
        draw.ellipse((x - 11, y - 11, x + 11, y + 11), fill=BG, outline=CYAN, width=5)
        text(draw, (x, y - 26), f"{spd}", font(28, True), YELLOW, anchor="mb")

    text(draw, (right, top - 34), "速度（px/s）", font(22), MUTED, anchor="ra")
    text(draw, (left, bottom + 92), "▲ 橫軸：距離（px）與速度進度 d（1,800 公尺封頂）　｜　障礙難度 d 持續升到 3,600 公尺", font(21), MUTED, anchor="la")

    out = ASSETS / "speed_curve.png"
    img.convert("RGB").save(out, "PNG", optimize=True)
    print("saved", out)


if __name__ == "__main__":
    make_architecture()
    make_flow()
    make_speed_curve()

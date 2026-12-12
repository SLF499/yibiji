"""生成「记一笔」的 PWA 图标（无外部素材，纯 PIL 绘制）。

用法：
  python tools/make_icons.py
输出：
  icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
"""
import os
from PIL import Image, ImageDraw, ImageFilter

BG = (9, 13, 18, 255)
MINT = (94, 234, 212, 255)
GLOW = (45, 212, 191, 64)
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")


def rounded_mask(size, radius_ratio):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
    return m


def render(size, mode="rounded"):
    """mode: rounded（透明圆角）| square（满铺，供 iOS / maskable）"""
    S = 4
    W = size * S
    content = 1.0 if mode == "rounded" else 0.80  # 安全区
    pad = W * (1 - content) / 2

    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if mode == "rounded":
        d.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * 0.22), fill=BG)
    else:
        d.rectangle([0, 0, W - 1, W - 1], fill=BG)

    # 右上角薄荷光晕
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W * 0.42, -W * 0.22, W * 1.12, W * 0.46], fill=GLOW)
    glow = glow.filter(ImageFilter.GaussianBlur(W * 0.09))
    img.alpha_composite(glow)

    # 笔触：从左下到右上的二次贝塞尔曲线
    p0 = (0.30, 0.72)
    p1 = (0.44, 0.32)
    p2 = (0.74, 0.30)
    pts = []
    for i in range(161):
        t = i / 160
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
        pts.append((pad + x * W * content, pad + y * W * content))

    stroke = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stroke)
    radius = W * content * 0.038
    # 用密集圆点「盖章」出笔触，比粗折线更平滑
    for (x, y) in pts:
        sd.ellipse([x - radius, y - radius, x + radius, y + radius], fill=MINT)
    img.alpha_composite(stroke)

    if mode == "rounded":
        img.putalpha(rounded_mask(W, 0.22))
    return img.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        ("icon-192.png", 192, "rounded"),
        ("icon-512.png", 512, "rounded"),
        ("icon-maskable-512.png", 512, "square"),
        ("apple-touch-icon.png", 180, "square"),
    ]
    for name, size, mode in jobs:
        render(size, mode).save(os.path.join(OUT, name))
        print("wrote", name)


if __name__ == "__main__":
    main()

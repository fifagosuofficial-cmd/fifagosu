"""분석 글에 넣는 그래프. 자바스크립트 없이도 보이는 HTML·SVG로 만들어요."""
from html import escape

_COLORS = ("a", "b", "c")


def _fig(title, inner, note="", legend=()):
    keys = "".join(f'<span><i class="ch-{_COLORS[i]}"></i>{escape(n)}</span>' for i, n in enumerate(legend))
    return (f'<figure class="ch"><figcaption>{escape(title)}</figcaption>'
            + (f'<div class="ch-key">{keys}</div>' if keys else "") + inner
            + (f'<small>{escape(note)}</small>' if note else "") + "</figure>")


def bars(title, rows, note="", hl=None):
    """rows: (이름, 값, 표시 글자). hl에 든 순번만 강조색, 나머지는 회색."""
    top = max(v for _, v, _ in rows)
    body = "".join(
        f'<li><span class="ch-l">{escape(name)}</span><span class="ch-t"><i class="ch-{"a" if hl is None or i in hl else "m"}" '
        f'style="width:{max(v / top * 100, .6):.1f}%"></i></span><b>{escape(text)}</b></li>'
        for i, (name, v, text) in enumerate(rows))
    return _fig(title, f'<ul class="ch-bars">{body}</ul>', note)


def diffs(title, rows, note=""):
    """rows: (이름, 차이). 가운데 0에서 오른쪽이 높음, 왼쪽이 낮음."""
    top = max(abs(v) for _, v in rows)
    body = "".join(
        f'<li><span class="ch-l">{escape(name)}</span><span class="ch-d"><i class="ch-{"a" if v >= 0 else "c"}" '
        f'style="{"left" if v >= 0 else "right"}:50%;width:{max(abs(v) / top * 50, .4):.1f}%"></i></span><b>{v:+.1f}</b></li>'
        for name, v in rows)
    return _fig(title, f'<ul class="ch-bars ch-diffs">{body}</ul>', note)


def pairs(title, names, rows, note="", unit="%"):
    """rows: (이름, 첫째 값, 둘째 값)."""
    top = max(max(a, b) for _, a, b in rows)
    body = "".join(
        f'<li><span class="ch-l">{escape(name)}</span><span class="ch-g">' + "".join(
            f'<span class="ch-t"><i class="ch-{_COLORS[k]}" style="width:{max(v / top * 100, .6):.1f}%"></i><b>{v:g}{unit}</b></span>'
            for k, v in enumerate((a, b))) + "</span></li>" for name, a, b in rows)
    return _fig(title, f'<ul class="ch-bars ch-pairs">{body}</ul>', note, names)


def lines(title, dates, series, ticks, note="", base=None, unit="배"):
    """series: (이름, 값 목록). ticks: 눈금 값. base: 기준선 값."""
    w, h, low, high = 600, 220, ticks[0], ticks[-1]
    x = lambda i: i / (len(dates) - 1) * w
    y = lambda v: h - (v - low) / (high - low) * h
    grid = "".join(f'<line x1="0" x2="{w}" y1="{y(t):.1f}" y2="{y(t):.1f}" class="{"ch-base" if t == base else "ch-grid"}"/>' for t in ticks)
    paths = "".join(f'<polyline class="ch-s{_COLORS[k]}" points="{" ".join(f"{x(i):.1f},{y(v):.1f}" for i, v in enumerate(vals))}"/>'
                    for k, (_, vals) in enumerate(series))
    labels = "".join(f'<span style="top:{y(t) / h * 100:.1f}%">{t:g}{unit}</span>' for t in ticks)
    hits = "".join(f'<rect x="{x(i) - w / (len(dates) - 1) / 2:.1f}" y="0" width="{w / (len(dates) - 1):.1f}" height="{h}"><title>'
                   + escape(f"{d} · " + ", ".join(f"{n} {vals[i]:g}{unit}" for n, vals in series)) + "</title></rect>" for i, d in enumerate(dates))
    ends = f"<span>{dates[0]}</span><span>{dates[len(dates) // 2]}</span><span>{dates[-1]}</span>"
    alt = title + ". " + " ".join(f"{n}: {dates[0]} {vals[0]:g}{unit}, 최저 {min(vals):g}{unit}, 최고 {max(vals):g}{unit}, {dates[-1]} {vals[-1]:g}{unit}." for n, vals in series)
    return _fig(title, f'<div class="ch-plot"><div class="ch-y">{labels}</div><svg viewBox="0 0 {w} {h}" preserveAspectRatio="none" role="img" '
                f'aria-label="{escape(alt)}">{grid}{paths}{hits}</svg></div><div class="ch-x">{ends}</div>', note, [n for n, _ in series])

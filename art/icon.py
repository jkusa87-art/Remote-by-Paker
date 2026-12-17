"""Ikona i animacja Pomocy Zdalnej by Paker (rysowane wektorowo, przezroczyste tło)."""
import cairocffi as cairo, math, sys, os
OUT = os.path.dirname(os.path.abspath(__file__))
S = 512
ORANGE = (0.94, 0.54, 0.14)

def rrect(c, x, y, w, h, r):
    c.new_sub_path(); c.arc(x+w-r, y+r, r, -math.pi/2, 0); c.arc(x+w-r, y+h-r, r, 0, math.pi/2)
    c.arc(x+r, y+h-r, r, math.pi/2, math.pi); c.arc(x+r, y+r, r, math.pi, 1.5*math.pi); c.close_path()

def glow(c, draw, color, width, layers=((14, .10), (8, .18), (4, .35))):
    for w, a in layers:
        c.set_source_rgba(*color, a); c.set_line_width(width + w); draw(); c.stroke()
    c.set_source_rgb(*color); c.set_line_width(width); draw(); c.stroke()

def bicep(c, x, y, s, color, a=1.0):
    """Znak Paker: napięty biceps (kontur)."""
    c.save(); c.translate(x, y); c.scale(s, s)
    def p():
        c.move_to(28, 30); c.curve_to(10, 34, -14, 34, -24, 26)          # spód ramienia
        c.curve_to(-36, 16, -40, -8, -34, -22)                             # zewnętrzna strona przedramienia
        c.curve_to(-32, -32, -24, -38, -16, -36)                           # pięść
        c.curve_to(-6, -34, -4, -26, -10, -22)
        c.curve_to(-16, -18, -18, -10, -16, -2)                            # wewnętrzna strona
        c.curve_to(-8, -18, 18, -22, 30, -6)                               # biceps
        c.curve_to(38, 4, 38, 22, 28, 30)
        c.close_path()
        c.move_to(-26, -26); c.curve_to(-22, -24, -18, -26, -16, -30)      # palce
    c.set_line_join(cairo.LINE_JOIN_ROUND); c.set_line_cap(cairo.LINE_CAP_ROUND)
    glow(c, p, color, 4.2, ((10, .12*a), (5, .25*a)))
    c.restore()

def frame(t=None):
    """t=None: ikona statyczna; t w [0,1): klatka animacji."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(surf)
    # cień pod całością
    c.save(); c.translate(256, 452); c.scale(1, .16); c.arc(0, 0, 200, 0, 2*math.pi); c.restore()
    g = cairo.RadialGradient(256, 452, 0, 256, 452, 200); g.add_color_stop_rgba(0, 0, 0, 0, .35); g.add_color_stop_rgba(1, 0, 0, 0, 0); c.set_source(g); c.fill()
    # --- monitor ---
    mx, my, mw, mh = 34, 60, 360, 250
    rrect(c, mx, my+6, mw, mh, 26); c.set_source_rgba(0, 0, 0, .35); c.fill()
    rrect(c, mx, my, mw, mh, 26)
    g = cairo.LinearGradient(0, my, 0, my+mh); g.add_color_stop_rgb(0, .25, .27, .32); g.add_color_stop_rgb(1, .10, .11, .14); c.set_source(g); c.fill()
    rrect(c, mx+2, my+2, mw-4, mh-4, 24); c.set_source_rgba(1, 1, 1, .10); c.set_line_width(2); c.stroke()
    sx, sy, sw, sh = mx+18, my+18, mw-36, mh-48
    rrect(c, sx, sy, sw, sh, 12)
    g = cairo.LinearGradient(sx, sy, sx+sw, sy+sh); g.add_color_stop_rgb(0, .06, .22, .40); g.add_color_stop_rgb(1, .03, .09, .20); c.set_source(g); c.fill()
    # okna na ekranie
    c.set_source_rgba(.35, .70, 1, .25); rrect(c, sx+20, sy+22, 130, 80, 8); c.fill()
    c.set_source_rgba(.35, .70, 1, .18); rrect(c, sx+164, sy+22, 140, 36, 8); c.fill(); rrect(c, sx+164, sy+68, 100, 34, 8); c.fill()
    c.set_source_rgba(.35, .70, 1, .14); rrect(c, sx+20, sy+116, 284, 40, 8); c.fill()
    # połysk
    c.move_to(sx, sy); c.line_to(sx+sw*.55, sy); c.line_to(sx+sw*.25, sy+sh); c.line_to(sx, sy+sh); c.close_path()
    c.set_source_rgba(1, 1, 1, .05); c.fill()
    # stopka monitora
    c.move_to(mx+mw/2-40, my+mh); c.line_to(mx+mw/2+40, my+mh); c.line_to(mx+mw/2+56, my+mh+46); c.line_to(mx+mw/2-56, my+mh+46); c.close_path()
    g = cairo.LinearGradient(0, my+mh, 0, my+mh+46); g.add_color_stop_rgb(0, .12, .13, .16); g.add_color_stop_rgb(1, .22, .24, .28); c.set_source(g); c.fill()
    rrect(c, mx+mw/2-100, my+mh+42, 200, 16, 8); c.set_source_rgb(.20, .22, .26); c.fill()
    # kursor na ekranie (w animacji krąży)
    if t is None: cx, cy = sx+212, sy+118
    else: cx, cy = sx+170 + 70*math.cos(2*math.pi*t), sy+95 + 38*math.sin(4*math.pi*t)
    def cur():
        c.move_to(cx, cy); c.line_to(cx, cy+44); c.line_to(cx+11, cy+33); c.line_to(cx+20, cy+52); c.line_to(cx+28, cy+48); c.line_to(cx+19, cy+30); c.line_to(cx+34, cy+30); c.close_path()
    cur(); c.set_source_rgba(*ORANGE, .35); c.set_line_width(12); c.stroke_preserve(); c.set_source_rgb(1, 1, 1); c.fill_preserve(); c.set_source_rgb(.08, .08, .1); c.set_line_width(2.5); c.stroke()
    if t is not None and (t * 4) % 1 < .25:  # „klik”
        r = 14 + 40 * ((t * 4) % 1)
        c.arc(cx, cy, r, 0, 2*math.pi); c.set_source_rgba(*ORANGE, .8 - 3*((t*4) % 1)); c.set_line_width(4); c.stroke()
    # --- telefon ---
    px, py, pw, ph = 330, 196, 140, 250
    rrect(c, px+6, py+8, pw, ph, 26); c.set_source_rgba(0, 0, 0, .35); c.fill()
    rrect(c, px, py, pw, ph, 26)
    g = cairo.LinearGradient(px, 0, px+pw, 0); g.add_color_stop_rgb(0, .28, .30, .35); g.add_color_stop_rgb(1, .12, .13, .16); c.set_source(g); c.fill()
    rrect(c, px+10, py+16, pw-20, ph-32, 16)
    g = cairo.LinearGradient(px, py, px+pw, py+ph); g.add_color_stop_rgb(0, .07, .07, .09); g.add_color_stop_rgb(1, .02, .02, .03); c.set_source(g); c.fill()
    rrect(c, px+56, py+7, 28, 5, 2.5); c.set_source_rgb(.05, .05, .06); c.fill()
    # biceps Paker na ekranie telefonu
    pulse = 1.0 if t is None else .75 + .25 * math.sin(2*math.pi*t*2)
    bicep(c, px+pw/2, py+ph/2+12, 1.05, ORANGE, pulse)
    # --- łącze: łuk z sygnałem ---
    ax0, ay0, ax1, ay1 = 120, 60, 420, 186
    def arc(): c.move_to(ax0+30, ay0-6); c.curve_to(200, -20, 400, 20, ax1, ay1-6)
    c.set_dash([2, 14]); c.set_line_cap(cairo.LINE_CAP_ROUND)
    glow(c, arc, ORANGE, 6, ((10, .10), (5, .2)))
    c.set_dash([])
    # paczki danych biegnące po łuku
    def bez(u):
        p0, p1, p2, p3 = (ax0+30, ay0-6), (200, -20), (400, 20), (ax1, ay1-6)
        return tuple((1-u)**3*p0[i] + 3*(1-u)**2*u*p1[i] + 3*(1-u)*u*u*p2[i] + u**3*p3[i] for i in range(2))
    for k in range(3):
        u = ((0 if t is None else t) + k/3 + .15) % 1
        x, y = bez(u)
        g = cairo.RadialGradient(x, y, 0, x, y, 20); g.add_color_stop_rgba(0, 1, .85, .6, 1); g.add_color_stop_rgba(.35, *ORANGE, .8); g.add_color_stop_rgba(1, *ORANGE, 0)
        c.set_source(g); c.arc(x, y, 20, 0, 2*math.pi); c.fill()
    # końcówki łuku
    for (x, y) in ((ax0+30, ay0-6), (ax1, ay1-6)):
        c.arc(x, y, 9, 0, 2*math.pi); c.set_source_rgb(*ORANGE); c.fill()
        c.arc(x, y, 4, 0, 2*math.pi); c.set_source_rgb(1, .92, .8); c.fill()
    return surf

if __name__ == '__main__':
    frame().write_to_png(os.path.join(OUT, 'icon.png'))
    os.makedirs(os.path.join(OUT, 'frames'), exist_ok=True)
    N = 24
    for i in range(N): frame(i / N).write_to_png(os.path.join(OUT, 'frames', f'f{i:02d}.png'))
    print('ok')

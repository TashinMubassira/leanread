"""Build the revised 3-slide presentation from the proposal deck.

Slide 1 (research problem) is kept as is; slides 2 and 3 are rebuilt to show
what was built and what the evaluation found. Speaker notes are replaced.

    python3 report/build_slides.py [--base report/assets/proposal_slides.pptx]
                                   [--out report/output/LeanRead_Slides.pptx]
"""
import argparse
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "docs" / "images"

INK, MUTED, KICKER = "18263A", "5F6670", "A9481A"
BLUE, ORANGE, GREY = "2B6CB0", "D9692A", "6B6F76"
CARD, BORDER, PAPER = "FFFDF9", "E4DFD5", "F7F5F0"
BLUE_SOFT, ORANGE_SOFT, GREY_SOFT = "DCE7F3", "F8E1D3", "E6E6E3"
PEACH = "F2B48A"
BODY, DISPLAY = "Inter", "Space Grotesk"

# Simulation results (analysis/output/simulation_summary.csv, 40 runs, seed 518).
SIM = {
    "static_legible": "29%",
    "cont_still": "11", "cont_legible": "99.8%",
    "disc_still": "0", "disc_legible": "94.5%", "disc_slower": "0.6 s",
    "anchor_with": "10 px", "anchor_without": "1,360 px",
}


def rgb(h):
    return RGBColor.from_string(h)


def text(slide, x, y, w, h, runs, size=14, color=INK, font=BODY, align=PP_ALIGN.LEFT,
         anchor=MSO_ANCHOR.TOP, spacing=None, line=None):
    """runs: str or list of paragraphs; each paragraph is a str or list of (text, opts)."""
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    paras = runs if isinstance(runs, list) else [runs]
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        if line:
            p.line_spacing = line
        if spacing and i:
            p.space_before = Pt(spacing)
        for seg in ([(para, {})] if isinstance(para, str) else para):
            t, o = seg if isinstance(seg, tuple) else (seg, {})
            r = p.add_run()
            r.text = t
            f = r.font
            f.name = o.get("font", font)
            f.size = Pt(o.get("size", size))
            f.bold = o.get("bold", False)
            f.italic = o.get("italic", False)
            f.color.rgb = rgb(o.get("color", color))
    return tb


def box(slide, x, y, w, h, fill=CARD, line=BORDER, radius=0.12, shape=MSO_SHAPE.ROUNDED_RECTANGLE):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    s.shadow.inherit = False
    if fill:
        s.fill.solid()
        s.fill.fore_color.rgb = rgb(fill)
    else:
        s.fill.background()
    if line:
        s.line.color.rgb = rgb(line)
        s.line.width = Pt(1)
    else:
        s.line.fill.background()
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = min(0.5, radius / min(w, h))
    if s.has_text_frame:
        s.text_frame.text = ""
    return s


def pill(slide, x, y, w, h, label, fill, color=INK, size=12):
    s = box(slide, x, y, w, h, fill=fill, line=None, radius=h / 2)
    tf = s.text_frame
    tf.margin_left = tf.margin_right = Inches(0.08)
    tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    for i, line in enumerate(label.split("\n")):
        if i:
            p.add_line_break()
        r = p.add_run()
        r.text = line
        r.font.name, r.font.size, r.font.bold = BODY, Pt(size), True
        r.font.color.rgb = rgb(color)
    return s


def clear_slide(slide, keep):
    """Remove every shape except those named in `keep`, and drop unused image relationships."""
    for sh in list(slide.shapes):
        if sh.name not in keep:
            sh._element.getparent().remove(sh._element)
    xml = slide._element.xml
    for rid, rel in list(slide.part.rels.items()):
        if "image" in rel.reltype and f'"{rid}"' not in xml:
            slide.part.drop_rel(rid)


def set_title(slide, kicker, title):
    for sh in slide.shapes:
        if not sh.has_text_frame:
            continue
        t = sh.text_frame.text
        if t.startswith("LEANREAD ·"):
            sh.text_frame.paragraphs[0].runs[0].text = kicker
            for r in sh.text_frame.paragraphs[0].runs[1:]:
                r.text = ""
        elif sh.is_placeholder:
            runs = sh.text_frame.paragraphs[0].runs
            runs[0].text = title
            for r in runs[1:]:
                r.text = ""


def set_notes(slide, notes):
    slide.notes_slide.notes_text_frame.text = notes


def screenshot(slide, path, x, y, w):
    h = w * 900 / 1440
    box(slide, x - 0.06, y - 0.06, w + 0.12, h + 0.12, fill="FFFFFF", line=BORDER, radius=0.1)
    slide.shapes.add_picture(str(path), Inches(x), Inches(y), Inches(w), Inches(h))
    return h


# --------------------------------------------------------------------------- slide 2
def build_slide2(s):
    keep = {sh.name for sh in s.shapes if sh.has_text_frame and (
        sh.is_placeholder or sh.text_frame.text.startswith(("LEANREAD ·", "LeanRead:")))}
    clear_slide(s, keep)
    set_title(s, "LEANREAD · 2 · RESEARCH APPROACH", "What I built: posture sets the text size")

    # Left: live demo screenshot
    x0, y0, w0 = 0.95, 1.98, 6.15
    h0 = screenshot(s, IMG / "demo-continuous-leanback.png", x0, y0, w0)
    text(s, x0, y0 + h0 + 0.14, w0, 0.3,
         [[("Live demo, leaning back: ", {"bold": True}),
           ("the text grows; the dashed line marks the line being read.", {})]],
         size=11.5, color=MUTED)

    # Right: pipeline
    X, W = 7.55, 4.9
    text(s, X, 1.9, W, 0.26, "HOW IT WORKS", size=12, color=BLUE, font=BODY)
    s.shapes[-1].text_frame.paragraphs[0].runs[0].font.bold = True
    steps = [
        ("Find the face", "MediaPipe, in the browser. Video is never saved."),
        ("Measure distance", "Eye spacing now vs. upright. Calibrated with 3 postures."),
        ("Smooth the signal", "One Euro filter: no jitter from tiny movements."),
        ("Resize, keep my place", "A policy picks the size. Anchoring holds my line."),
    ]
    y = 2.24
    for i, (title, detail) in enumerate(steps, 1):
        c = box(s, X, y + 0.03, 0.4, 0.4, fill=INK, line=None, shape=MSO_SHAPE.OVAL)
        tf = c.text_frame
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.alignment = PP_ALIGN.CENTER
        r = p.add_run()
        r.text = str(i)
        r.font.name, r.font.size, r.font.bold = DISPLAY, Pt(15), True
        r.font.color.rgb = rgb(PAPER)
        text(s, X + 0.55, y, W - 0.55, 0.62,
             [[(title, {"bold": True, "size": 15})], [(detail, {"size": 12, "color": MUTED})]],
             spacing=1)
        y += 0.66

    # Right, below: the three policies
    y = 4.98
    text(s, X, y - 0.02, W, 0.26, "THREE WAYS TO SIZE THE TEXT", size=12, color=ORANGE)
    s.shapes[-1].text_frame.paragraphs[0].runs[0].font.bold = True
    rows = [
        ("Static", GREY_SOFT, "never changes (baseline)"),
        ("Continuous", BLUE_SOFT, "follows distance smoothly"),
        ("Discrete", ORANGE_SOFT, "3 sizes: near · mid · far"),
    ]
    y += 0.32
    for name, fill, rule in rows:
        pill(s, X, y, 1.35, 0.3, name, fill, size=11.5)
        text(s, X + 1.5, y + 0.02, W - 1.5, 0.3, rule, size=12.5, anchor=MSO_ANCHOR.MIDDLE)
        y += 0.38

    set_notes(s, NOTES[1])


# --------------------------------------------------------------------------- slide 3
def build_slide3(s):
    keep = {sh.name for sh in s.shapes if sh.has_text_frame and (
        sh.is_placeholder or sh.text_frame.text.startswith(("LEANREAD ·", "LeanRead:")))}
    clear_slide(s, keep)
    set_title(s, "LEANREAD · 4 · CONTRIBUTION & EVALUATION", "What’s new, and what the tests show")

    # Row 1: contributions
    cards = [
        ("Lean back, not just lean in", "Calibrated to each reader. Earlier work only magnified on lean-in."),
        ("How should text change?", "Continuous vs. discrete, with the same target sizes."),
        ("Never lose the line", "Reading-position anchoring for every resize."),
    ]
    x, w, gap = 0.9, 3.73, 0.18
    for i, (t, d) in enumerate(cards):
        cx = x + i * (w + gap)
        box(s, cx, 1.86, w, 1.0)
        box(s, cx, 1.86, 0.09, 1.0, fill=[BLUE, ORANGE, INK][i], line=None,
            shape=MSO_SHAPE.RECTANGLE)
        text(s, cx + 0.28, 1.98, w - 0.42, 0.8,
             [[(t, {"bold": True, "size": 15})], [(d, {"size": 12, "color": MUTED})]], spacing=2)

    # Row 2: technical evaluation
    lbl = text(s, 0.9, 3.08, 11.6, 0.28,
               [[("TECHNICAL EVALUATION", {"bold": True, "color": BLUE}),
                 ("   40 simulated reading sessions, running the app’s own code", {"color": MUTED})]],
               size=12)
    tiles = [
        (GREY, SIM["static_legible"], "of the time readable", "Static: text never adapts"),
        (BLUE, SIM["cont_still"] + " / min", "resizes while sitting still",
         f"Continuous: {SIM['cont_legible']} readable"),
        (ORANGE, SIM["disc_still"] + " / min", "resizes while sitting still",
         f"Discrete: {SIM['disc_legible']} readable"),
        (INK, "≤ " + SIM["anchor_with"], "line movement on resize",
         f"Without anchoring: up to {SIM['anchor_without']}"),
    ]
    tw, tg = 2.77, 0.16
    for i, (col, big, label, sub) in enumerate(tiles):
        tx = 0.9 + i * (tw + tg)
        box(s, tx, 3.44, tw, 1.55)
        box(s, tx, 3.44, tw, 0.08, fill=col, line=None, shape=MSO_SHAPE.RECTANGLE)
        text(s, tx + 0.22, 3.62, tw - 0.4, 0.55, big, size=30, color=col, font=DISPLAY)
        s.shapes[-1].text_frame.paragraphs[0].runs[0].font.bold = True
        text(s, tx + 0.22, 4.2, tw - 0.4, 0.75,
             [[(label, {"bold": True, "size": 12.5})], [(sub, {"size": 11, "color": MUTED})]],
             spacing=2)

    # Row 3: user study band
    box(s, 0.9, 5.17, 11.55, 1.36, fill=INK, line=None, radius=0.14)
    text(s, 1.15, 5.36, 1.8, 0.3, "User study", size=14, color=PEACH)
    s.shapes[-1].text_frame.paragraphs[0].runs[0].font.bold = True
    text(s, 1.15, 5.68, 8.3, 0.7,
         [[("Built and ready: ", {"bold": True}),
           ("all 3 interfaces, posture cues every 20 s, counterbalanced order. "
            "Next step: run it with participants.", {})],
          [("Measures: reading speed, comprehension, manual zooms, posture compensation, "
            "comfort, distraction, usability.", {"color": "C9D2DD", "size": 12})]],
         size=13, color=PAPER, spacing=3)
    pill(s, 9.55, 5.55, 2.65, 0.52, "Prediction: discrete >\ncontinuous > static", PEACH, size=11.5)

    set_notes(s, NOTES[2])


# --------------------------------------------------------------------------- webcam slide
def build_webcam_slide(prs, template, position):
    """New slide showing the system working with a real webcam, inserted at `position` (0-based)."""
    import copy
    s = prs.slides.add_slide(template.slide_layout)
    for ph in list(s.placeholders):
        ph._element.getparent().remove(ph._element)
    for sh in template.shapes:  # kicker, title and footer from the template slide
        if sh.has_text_frame and (sh.is_placeholder or sh.text_frame.text.startswith(("LEANREAD ·", "LeanRead:"))):
            s.shapes._spTree.append(copy.deepcopy(sh._element))
    ids = prs.slides._sldIdLst
    el = ids[-1]
    ids.remove(el)
    ids.insert(position, el)
    set_title(s, "LEANREAD · 3 · WORKING PROTOTYPE", "It works with a real webcam")

    panels = [
        ("Leaning in", ORANGE, ORANGE_SOFT, "webcam-leanin.png", "Face looks bigger → text shrinks"),
        ("Sitting normally", INK, GREY_SOFT, "webcam-normal.png", "Calibrated reading posture"),
        ("Leaning back", BLUE, BLUE_SOFT, "webcam-leanback.png", "Face looks smaller → text grows"),
    ]
    w, gap, x0, y0 = 3.73, 0.18, 0.9, 2.28
    h = w * 570 / 760
    for i, (label, col, soft, img, sub) in enumerate(panels):
        x = x0 + i * (w + gap)
        t = text(s, x, 1.88, w, 0.32, label, size=17, color=col, font=DISPLAY)
        t.text_frame.paragraphs[0].runs[0].font.bold = True
        box(s, x - 0.04, y0 - 0.04, w + 0.08, h + 0.08, fill="FFFFFF", line=BORDER, radius=0.1)
        s.shapes.add_picture(str(IMG / img), Inches(x), Inches(y0), Inches(w), Inches(h))
        pill(s, x, y0 + h + 0.14, w, 0.34, sub, soft, size=12)

    box(s, 0.9, 5.74, 11.55, 0.88, fill=INK, line=None, radius=0.14)
    t = text(s, 1.15, 5.92, 2.3, 0.3, "What the camera sees", size=14, color=PEACH)
    t.text_frame.paragraphs[0].runs[0].font.bold = True
    text(s, 3.55, 5.86, 8.7, 0.7,
         [[("Dots: ", {"bold": True}), ("face landmarks, found right in the browser (video is never saved).", {})],
          [("Orange line: ", {"bold": True}),
           ("the distance between the outer eye corners. The shorter it gets, the farther away I am.", {})]],
         size=13, color=PAPER, spacing=3)
    set_notes(s, WEBCAM_NOTES)
    return s


# --------------------------------------------------------------------------- notes
NOTES = [
    # Slide 1, ~45 s
    "(~45 seconds)\n"
    "Hi everyone, I’m Taseen Mubassira, and my project is called LeanRead.\n\n"
    "When people sit at a laptop, they don’t stay still. Sometimes they lean in close to focus. "
    "Other times they lean back to relax while they read.\n\n"
    "But the text on the screen never changes size. So after leaning back, the words look tiny. "
    "Then people have to stop and zoom in, or lean forward again just to read. That breaks their focus.\n\n"
    "People read on laptops for hours, so this happens a lot. I think the screen should adjust to the "
    "reader, not the other way around. That’s the problem I worked on.",

    # Slide 2, ~75 s
    "(~75 seconds)\n"
    "So here’s what I built. LeanRead runs in the web browser and uses the webcam that’s already on the laptop.\n\n"
    "Step one: it finds the face. The video never leaves the computer and is never saved.\n\n"
    "Step two: it measures how far away the face is. It compares the space between the eyes now with the "
    "space when sitting upright. At the start, each person shows it three postures: upright, leaning in and leaning back.\n\n"
    "Step three: it smooths the readings, so tiny movements don’t make the text jump.\n\n"
    "Step four: it picks a text size. Leaning back makes the text bigger. Leaning in makes it smaller. "
    "But every size change moves the words around. So I added anchoring. It keeps the line being read in the same spot on the screen.\n\n"
    "I built two ways for the text to change. The continuous version grows and shrinks smoothly. "
    "The discrete version has just three sizes, near, middle and far, and it waits a moment before switching. "
    "Normal text that never changes is the baseline.",

    # Slide 3, ~60 s
    "(~60 seconds)\n"
    "So what’s new? Earlier work made text bigger when people lean in close. LeanRead also handles leaning back, "
    "and it’s calibrated to each person. My main question is not just whether text should change, but how. "
    "And anchoring makes sure nobody loses their place.\n\n"
    "Before testing with people, I tested the system with forty simulated reading sessions, using the same code as the app. "
    "Normal text was easy to read only twenty-nine percent of the time. "
    "The continuous version was the most accurate, but it changed size about eleven times a minute, even when sitting still. "
    "The discrete version almost never changed while sitting still, but it was a little slower. "
    "Anchoring kept the line within ten pixels. Without it, the line jumped off the screen.\n\n"
    "I also built a full user study, where people try all three versions while following posture cues. "
    "Based on the simulation, I expect people to prefer both adaptive versions over normal text, "
    "and the discrete version most of all, because it stays still while sitting still. "
    "Running the study with people is the next step.\n\n"
    "Thank you!",
]

WEBCAM_NOTES = (
    "(~25 seconds)\n"
    "Here is LeanRead working with my real webcam. These are three pictures of me during calibration.\n\n"
    "The small dots are points on my face. LeanRead finds them right in the browser. "
    "The orange line connects the outer corners of my eyes.\n\n"
    "When I lean in, my face looks bigger, so the line gets longer. When I lean back, my face looks smaller, "
    "so the line gets shorter. That is how LeanRead knows how far away I am, and it changes the text size to match."
)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=str(ROOT / "report" / "assets" / "proposal_slides.pptx"))
    ap.add_argument("--out", default=str(ROOT / "report" / "output" / "LeanRead_Slides.pptx"))
    a = ap.parse_args()
    prs = Presentation(a.base)
    s1, s2, s3 = prs.slides
    set_notes(s1, NOTES[0])
    build_slide2(s2)
    build_slide3(s3)
    build_webcam_slide(prs, s2, position=2)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    prs.save(a.out)
    print("wrote", a.out)


if __name__ == "__main__":
    main()

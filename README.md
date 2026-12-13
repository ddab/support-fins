# Support Fins

**Tip a part on edge, and Support Fins adds the breakaway support fins that make that
orientation printable — baked right into the STL.**

Live at **[printfins.com](https://printfins.com)**. Runs entirely in your browser: nothing
uploads, nothing installs, no account.

## Why

Printing a part flat is usually the weakest way to print it. Lying or diagonal layer
orientation tests up to ~3× stronger than standing up. Most people print flat anyway,
because the strong orientation needs supports, and slicer supports scar the surface, waste
plastic, and take longer to pick off than the part took to design.

Designed-in fins fix that, and they beat slicer supports in one way a slicer can't touch:
the support lives in the STL. Upload it anywhere — any printer, any filament, any slicer —
and it still comes out right. A slicer only ever outputs gcode for one machine.

No slicer generates these. OrcaSlicer's whole style list is Grid / Snug / Organic / Tree
Slim / Strong / Hybrid, and none of them modify the mesh or bond to the part on purpose.
The technique isn't new (Slant3D has evangelized designed-in supports for years), but until
now you had to CAD it by hand every time.

## How it works

1. Import an STL, 3MF, STEP or OBJ.
2. Rotate it. You're in control — Support Fins suggests, it never decides for you.
3. It shows you live: overhang count, how many can take a real fin, height, bed contact.
   Point at the load direction, answer one question — _does it pull apart, or does it
   lever?_ — and it scores orientations for strength too.
4. Export. Fins and a bed pad come baked into the STL (or 3MF).

**Why you pick the rotation, not the software:** "stronger" means nothing without a load
direction, and the geometry doesn't contain one. Turn a solver fully loose and it'll hand
you a part 155 mm tall balanced on a needle with two sail-sized fins — technically optimal,
completely unprintable. (Ours did exactly that.) So the human makes the one call the
software can't, and the software does the rest.

## Status

The web app is live and does the full loop: load, rotate, score, fin, export. The geometry
engine is validated against third-party STLs and pinned by an offline test suite.

Working: overhang detection, bed-reachability, contoured breakaway fin walls, orientation +
load-direction scoring, the combined fin (wall + tines that fuse into the part — the whole
point; see `docs/FIN-SPEC.md`), optional sway braces that tie tall parts' sides on all
the way up (auto, or click an upright side in Draw), hand-placed gussets that stand off
an upright side to hold up an overhang above it, STL, 3MF, STEP and OBJ import, STL and 3MF export.

Still open: scale-aware fin profiles, and the bed pad on tilted exports.

### Nozzle size and wall lines

Set **Nozzle** (0.2–2.0 mm) to your printer's nozzle and the support widths follow it;
**Wall lines** (2 / 4 / 6 / 8) makes walls, wedges and sway braces thicker for tall parts.
The contact tip and tines stay one line wide either way. See
[the nozzle guide](docs/NOZZLE.md) for the sizes and what to check in the slicer.

### Rounded support feet

**Rounded feet** optionally rounds the corners of FDM bed-standing wall,
squat, wedge and Sway feet inside their existing clearance envelope. It starts
off, so existing geometry stays unchanged. Vertical/resin pin mode keeps its own
windowed/undercut feet, even if the setting is saved as on. The choice is undoable and saved in
3MF sessions. Engine callers opt in with `tunables: { roundFeet: true }`;
direct Sway callers use `roundFeet: true`. Omitted/false restores ordinary feet.
Segment joints overlap inside the foot contour rather than meeting face to face.
Rounding removes corner area; plate adhesion and tall-print stability have not
been physically compared. Check the sliced first layers and print-test before
using it for tall parts.

### Sway braces for tall parts

**Full brace depth** is an optional checkbox under Sway. It starts off, keeping
the usual 60 mm depth limit. On, **Brace depth** uses its selected 5–50% of the
actual brace height beyond that limit: a 999 mm brace at 15% reaches about 150 mm.
The wider foot needs more plate space and material; model/support collisions can
still shorten or refuse a brace. Check the build-volume preview and sliced first
layers. Thickness, contact tines and grip rules are unchanged; deeper metre-high
braces have not been physically print-tested. Undo/redo and 3MF sessions retain
the checkbox. Direct callers opt in with `sway: { on: true, uncappedDepth: true }`.

Tall, slender parts have a problem the fins were never built for: nothing overhangs, but
as the part grows, the nozzle's drag and each layer shrinking as it cools push the top
around. The part drifts, sags or wobbles, and every movement shows up as a layer line.
Sway braces stop that by tying the part's upright sides to a stiff support all the way up.

**What a sway brace is:** a vertical rib standing **edge-on** to an upright side (its stiff
direction). It's deep at the bed and tapers to a 4 mm flat top, gets thicker as it gets
taller, and sits on a thin foot on the plate. One-layer horizontal tines, spaced **evenly
up the full height**, tie it to the part. Like every support here, it stands off by the
breakaway gap and snaps off; only the tines touch the part.

**Using it:** tick **Sway braces (tall parts)** in the options panel. It's off by default.

- **Auto** braces the tallest sides for you: up to four faces facing different ways, so
  both axes are held, with each rib placed where its face reaches highest.
- **Draw**: one click on an upright side stands a brace there. Click a support you placed
  to select it (amber), then press **Delete** or **Remove selected**; Undo brings it back.
- Three settings appear while it's on: **Brace grip from** (height the tines start;
  0 = the whole height), **Brace tine spacing** (default 6 mm) and **Brace depth**
  (% of height at the bed; default 15%).
- Braces keep at least 1 mm of air between them. One that would run into another,
  for example straight across a narrow channel, is refused with a reason rather than
  fused into a bar that won't break away.

**Why this shape, not the old Brace fin:** the Brace fin lies flat against the face, so it
bends the easy way exactly when the part leans into it, and its tines bunch at the base
and spread out going up, leaving the top of a tall part, where the sway is, nearly
untied. Every number and the reasoning behind it is in `docs/FIN-SPEC.md` ("Sway
braces"); the code is `web/sway.js`, and `tests/sway.test.js` pins its behaviour.

**Status: printed.** Developed on a 249 mm fence-post cap, where Auto places 4 braces
(about 20 g of support) and hand-placed braces follow its gable up to 225 mm. Two test
prints (2026-09-22) both came out clean, so the defaults below — depth, thickness and
tine spacing — are the printed ones, not estimates.

### Gussets: fins off a side of the part

Some overhangs have nothing under them but more part, like the arm of an upside-down L.
A plate fin can't reach it without standing in the way, and the overhang is often too
far from the bed to be worth a tall wall anyway. A **gusset** comes off the upright side
instead. It is a wedge-shaped fin whose underside climbs at 50° from level, so it
prints without support of its own, and whose top holds up the overhang.

![Placing a gusset under an upside-down L](docs/images/gusset-place.gif)

**Using it:** in **Draw**, pick **Gusset** from the shape buttons above the hint:

![The Draw shape buttons: Line, Curve, Gusset and Hoop](docs/images/draw-shapes.png)

Click the point on
the overhang you want held, then the side of the part the gusset should come off. The
gusset slides along that side to line up with your point and ends right at it, so the
second click only picks the side (and has to be below the overhang). Or click the side
first, then how far out on the overhang to reach. Either way it runs square off the side,
and the preview shows it before you commit. Hoops take their two clicks in either order
too. Backspace takes back the first click; Esc or a right
click cancels. Place as many as you like, side by side.

![Two gussets holding up the arm of an upside-down L](docs/images/gusset-app.png)

**How it holds on:**

- **Side tines, always.** One-layer tines tie the gusset's inner edge to the side, with one
  in its very first layer (so it never starts printing in air), one in its top layer, and
  the rest at most 2 mm apart. They're built even with Tines off.

  ![Side tines along a gusset's inner edge, from its first layer to its top](docs/images/gusset-side-tines.png)

- **Top tines** bite into the overhang when its underside is sloped and Tines is on. A flat
  ceiling gets none (horizontal tines have nothing to bite), so the gusset stops 0.2 mm
  short and the ceiling's first layer bridges onto it, like any other fin.
- Like every support here, it stands off the part by the breakaway gap, and only the
  tines touch it.

Its top follows whatever it holds up: a sloped or round underside (a boss through a
wall, say), or a groove or step in it, which the gusset bridges under. Under a lip that
curves along the side, each gusset still runs square off the side, so a few placed
along it hold the whole curve:

![Two gussets holding a curved lip off the side of a part](docs/images/gusset-curved-lip.png)

**Sides that curve or lean.** The side doesn't have to be a straight wall. A hub that
flares out into a disc (a cable reel's, say), or a side that leans in under the overhang,
takes a gusset too, and you can click on the curve itself, up to 70° from upright. Where
a straight gusset won't fit, the gusset follows the side instead: its inner edge traces
the side's outline from the click, kept the breakaway gap off it. Under a flare, the
gusset fills the curved corner between the upright part and the overhang, with its side
tines into the upright part and on up the curve, one per millimetre, until the curve
flattens to within 20° of level. Over a side that leans in, the gusset stands on the side,
a foot gap off it. Auto's gussets and the paint bucket's Gusset and Hoop fills find these sides too, where
no upright side is next to the overhang. On a reel printed hub down, Auto now places
78 gussets under the bell instead of 27, and the bucket fills it with 42 instead of
refusing.

![A gusset filling the curved corner under a reel's flaring bell, side tines into the hub and on up the curve](docs/images/gusset-curve-tines.png)

**Notches.** If something hangs down into a gusset's way, a stem under the arm, a boss
or a rib, the gusset steps around it: its top comes down under the obstacle's bottom,
with the breakaway gap all round, and goes back up to the overhang beyond it. The
notch's walls are square, standing the gap off the obstacle's sides, and side tines run
up them into the obstacle, the same way the gusset's inner edge is tined to the side. So one
gusset can reach past it to the arm's tip, the way a plate cut around it by hand would.
It still has to fit: the 50° underside has to pass under the obstacle, so a gusset
reaching only just past it may be refused where a longer one stands.

![One gusset off a C bracket's upright, notched around the stem hanging from the arm, with side tines up the notch's wall](docs/images/gusset-notch.png)

On a straight side with nothing in the way nothing changes. A very short gusset tucked
right under a flare's steep start is still refused, since there is no upright side there
to hold it: reach further out, or click lower.

A gusset is refused, with the reason, if the side isn't solid where its tines go, if the
reach is too short, if it would run into the part, or if it would touch another support
(the two would fuse into one piece).

![The printed L with its gusset still attached](docs/images/gusset-print.jpg)

**Status: printed once.** Tested on a 25 × 20 × 35 mm upside-down L (2026-10-28) with
default settings. The angle, gap and tine spacing are the starting values, not tuned
from prints yet. The numbers and reasoning are in `docs/FIN-SPEC.md` ("Gussets"), the
code is `web/gusset.js`, and `tests/gusset.test.js` pins its behaviour.

#### Hoops: a gusset round an overhang's edge

A straight gusset runs square off the side, so under a rounded tab with a screw hole
in it, it would run straight under the hole. A **hoop** follows the overhang's edge
instead: out from the side along one edge, round the end and back to the side,
leaving the middle (and the hole) open.

**Using it:** in **Draw**, pick **Hoop**. Click the side under the overhang, then click
the overhang. The hoop finds the overhang's edge by itself and runs just inside it.
A tab on a lip works too, like an eyelet sticking out of a rim inside a tube: the hoop
goes round the eyelet, then runs straight across under the lip to the wall, curved
or not.
Both of its ends are tined to the side, the same way a gusset's inner edge is, with
Tines on or off. Its underside climbs at the gusset angle along the hoop from each end,
so it's deepest where it meets the side and shallowest halfway round. It keeps clear
of the part and of other supports the same way a gusset does.

A hoop is refused, with the reason, if there's no overhang between the tab and the side
you clicked (use a gusset there), or for any of a gusset's reasons.

**Status: not printed yet.** The code is `web/hoop.js`, and `tests/hoop.test.js` pins its
behaviour on a plate with a rounded, holed tab (`hoop_tab.stl`), a tube with eyelets
on its inner lips (`eyelet_rim.stl`), and a tube with a round boss through its wall
(`boss_tube.stl`).

#### Gussets and hoops in Auto

Auto can place gussets and hoops itself. Open **More settings** and find the **Auto can
use** list. Its rows say which kinds of support Auto (and Full coverage) may place, and in
what order:

![The Auto can use list, reordered: Hoops and Gussets at the top, Straight walls unticked, Curved and Edge walls below](docs/images/auto-can-use.png)

*Here hoops and gussets go first, then curved walls and edge walls hold what they leave,
with no rows across the middle.*

| Row | Default | What it lets Auto place |
|---|---|---|
| **Straight walls** | on | the usual rows of walls across each overhang, on the plate (or on the part below) |
| **Edge walls** | on | walls along each overhang's free edges, just inside the edge |
| **Curved walls** | off | walls that follow a curved overhang; more plastic |
| **Gussets** | off | gussets off an upright side, under overhang the walls can't reach well |
| **Hoops** | off | hoops round an overhang with a hole in it |

**The order is the priority.** Drag a row by its grip (or anywhere on it), or use its ▲▼
arrows. A ticked kind higher up claims the overhang first; the ones below it only fill what
it leaves. Each change is one Undo step, and the order is saved with the session. The
default (the order above, Straight and Edge walls ticked) is exactly what Auto always did.
What the order changes:

- **Edge walls above Straight walls**: every overhang, level or sloped, gets walls along its
  free edges first, cut into pieces that can still be pulled out. Edges that sit against
  the part going down get none, since the layer is anchored there. The rows then fill only
  where the middle is more than 6 mm from those edge walls, so a narrow strip is held along
  its edges with nothing down its middle. Where edge walls would hold less than the rows,
  that overhang keeps its rows. Below Straight walls, Auto adds an edge wall only where it
  pays for its plastic, as it always has.
- **Straight walls unticked**: no rows. Ticked edge walls stay, so you can have edge walls
  and gussets with nothing across the middle.
- **Gussets or Hoops above every ticked wall**: they go first. Auto works out where they'd
  stand, builds the walls clear of those spots, stands the gussets against the walls it
  built, then adds walls under whatever is still bare. On the test parts this left far less
  bare than walls-first: 23.0 → 5.5 mm² on one enclosure, 304 → 15 mm² on a part with
  large overhangs, for about the same plastic.
- **Hoops above Gussets**: a hoop is tried first everywhere, not only round a hole.
- **Curved walls** bend whichever walls stand where an overhang curves, so their place
  among the walls changes nothing; only whether they're above the gussets.

The paint bucket's Line and Curve fills follow the Edge walls row too.

With Gussets and Hoops unticked, Auto builds exactly what it always did. With them
ticked below the walls (the default order), Auto decides between a wall and a gusset like
this:

1. **Short walls from the plate stay.** They're sturdy and don't leave tine marks on
   the side.
2. **A tall wall is swapped for gussets** when the wall is at least 3 times as tall as
   the gussets would be, and the gussets hold at least 95% of what the wall held. A
   wall under 10 mm is never swapped. Example: a boss half way up a tube used to get a
   69 mm wall from the plate; now it gets two short gussets off the tube.
3. **Overhang still bare gets a gusset** off the nearest upright side: a tab sticking
   out of a side with nothing under it, or anything over the part with **Plate only**
   ticked.
4. **A hoop is used** where the overhang has a hole in it, or where a gusset won't fit.

**Gusset density** (under the boxes, shown while Gussets or Hoops is ticked) sets how
many go in:

![The Gusset density slider, dragged to dense](docs/images/gusset-density.png)

Drag it right to put them closer together and have Auto keep looking longer on
a big part; left for fewer. On a part with large overhangs it can more than double the
gussets: one test part went from 38 at sparse to 81 in the middle (the default) and 157 at
dense. It can't help red that no upright side is near, since a gusset reaches at most 40 mm;
leave **Straight walls** on for the middle of a big flat face. Walls are set by **Wide-face
coverage** as before, and the paint bucket's Gusset and Hoop fills follow the slider too.

Every gusset and hoop goes through the same checks as one you draw, so none can run
into the part or touch another support. Untick **Straight walls** to leave everything
to the curved walls, gussets and hoops. The readout counts gussets apart from walls,
e.g. "1 support fin · 10 tines + 2 gussets".

The rules and numbers are in `docs/FIN-SPEC.md` ("Auto can use"), the code is
`web/fins/gussets.js`, and `tests/autogusset.test.js` pins it on the three test parts.
**Not printed yet.**

#### Circles: a ring wall under a round overhang

For the underside of a round cap, a flange round a post or a disc on a stem, pick
**Circle** in **Draw**:

1. Click the centre of the ring. Over a hole or a stem, click where the centre looks to
   be: the ring is centred on that spot at the rim's height, not on whatever the click
   happens to hit behind it.
2. Move out to the rim. A preview ring follows the pointer.
3. Click a point on the red faces for the rim, and the ring goes in.

The ring stands as two half circles, end to end, so each half breaks away by itself (a
single closed loop would have nothing to grab). Each half is an ordinary curved wall: it
follows the overhang, gets tines, and is refused tighter than 5 mm of radius. A ring too
small says so and keeps the centre, so the next click can try a wider rim. Backspace takes
back the centre; Esc or a right click cancels. Select a ring to remove it in one go. It is
saved with the session and follows the part when it turns. The code is `web/drawcircle.js`,
tested in `tests/drawcircle.test.js`. **Not printed yet.**

#### Fill an overhang (paint bucket)

Placing supports one click at a time is slow along a long lip. The paint bucket fills
a whole overhang at once:

![Filling a long curved lip with gussets in one click](docs/images/paint-bucket.gif)

1. In **Draw**, pick the shape you want: **Line**, **Curve**, **Circle**, **Gusset** or **Hoop**.
2. Turn on **Fill an overhang** (the bucket button under the shapes).
3. Hover a red overhang: all of it lights up blue, so you can see what one click covers.
4. Click it. Every support of that shape that fits goes in, placed the way Auto would
   place them under that one overhang.

What you get:

- **Line** lays straight walls, **Curve** lays walls that bend where the overhang does,
  **Gusset** and **Hoop** stand off the upright sides under it. **Circle** lays rings
  8 mm apart round a round overhang, clear of a round hole or post in the middle of it,
  and refuses an overhang whose edge isn't round.
- Each support is an ordinary drawn one: click it to select it, then **Delete** or
  **Remove selected**. One **Undo** takes back the whole fill.
- A small bore that Auto leaves bare on purpose is filled too, because you clicked it.
- If nothing of that shape fits (a gusset with no upright side under the overhang, a
  hoop with no hole or edge to follow), nothing is placed and the readout says why.
  Try another shape.
- Filling the same overhang twice adds a second set; Undo removes it.
- A big overhang takes a moment (about 3 s for hoops on a 290 mm² lip); the readout
  says "filling the overhang…" meanwhile.

Click **Fill an overhang** again to go back to placing one support at a time. The code
is `web/fins/bucket.js`, tested in `tests/bucket.test.js`.

### Section view: see inside the part

Supports inside a tube, a box or a bore are hard to see, and hard to click. The
**Section** badge under the view cuts the part with a plane, like a section analysis
in CAD, so you can look inside and draw there:

![Cutting a tube across Z, then across Y, and sliding the cut](docs/images/section-cut.gif)

1. Click **Section** in the bar under the view.
2. Pick **Cut across X**, **Y** or **Z** to cut square to one of the bed's axes. It
   keeps the half away from you.
3. Drag the slider to slide the cut from one end of the part to the other; the number
   beside it is how far in it is, in mm.

More controls in the same popover:

- **Ghost** (the default) shows the cut-away half as faint glass, so you keep your
  bearings; **Hide** leaves it out. Clicks go through the glass to what's behind it.
- **Flip** keeps the other half instead.
- **Re-aim** points the cut at the current view again, through the part's middle.
- The arrow and rings on the cut push and tilt it by hand; Shift + scroll pushes it
  1 mm a notch.

Clicks land on the part you can see, so you can draw supports inside while the cut is
on. It only changes the view: it isn't saved, and the export is always the whole part.
Click **Section** again to turn it off.

### Split a part and glue it back together

For a part too tall for the printer, or one that prints better as two pieces. **Split**,
in the top bar, cuts it in two and adds a seam for the glue:

![The top bar with the Split button ringed, left of Add fins](docs/images/split-button.png)

1. Click **Split**. An orange sheet shows the cut, and the skirt is drawn on the part.
2. Pick **Cut across X**, **Y** or **Z**, then say where: click the part, slide the cut, or
   type it in mm. A click on a flat face square to the cut (a ledge, a shoulder) puts it
   flush with that face, the skirt standing on it; anywhere else, at the layer you click. A
   blue sheet shows where a click would cut, brighter on a face. To cut at an angle,
   rotate the part first: the cut stays square to the bed.
   Where the cut goes through several things standing side by side, **Cut off: One piece**
   takes just one of them: click it, and the others stay whole. A click on its top picks it
   without moving the cut, unless the cut is above it.
3. Click **Split part**. The halves stand side by side on the plate as two models, each
   on its own to turn, support and export. **Undo** in the message at the bottom (there
   for a minute) brings the whole part back. Where the cut takes off what held several
   things together, as with the top off an enclosure whose insides hang from it, each loose
   piece is a model of its own.

![An enclosure about to be split across Z: the orange sheet is the cut, the orange line round it the skirt, and the Split part panel is on the right](docs/images/split-app.png)

![The two halves side by side on the plate, the lower one with its skirt standing up round the cut](docs/images/split-halves.png)

One half keeps a **skirt**: a thin wall that stands up past the cut beside the other half,
so it can't slide while the glue sets. It tapers back into the part underneath, and both
halves are laid with the cut level and the skirt pointing up, so it prints without support.

![Close-up of the skirt: a thin lip standing just past the cut, tapering back into the wall below](docs/images/split-skirt.png)

**Skirt on** picks the half that carries it: bottom or top, left or right, front or back.
**Skirt side** puts it round the **outside**; **inside**, lining the hollow so the outside
stays clean; or **both**. Outside goes all round each of several things standing side by
side, and round anything inside the part that the cut makes a piece of its own, such as a
bowl hanging in an enclosure. It follows walls set back behind a gap that opens to the
outside, but not walls and holes closed off in the middle of the part: pick **both** for
those. The skirt needs its own height of wall above the cut: closer than that under a lid,
it is left out where it would run into it.

The skirt doesn't have to go all the way round. **Skirt** sets where you start: **All
round**, or **Brush on**, with none until you put it there (on any wall: it sets **Skirt
side** to both). Then pick what **Clicks** do, **Add skirt** or **Remove**, and use either:

- **Brush**: drag along the cut. The circle is what it covers, and its width is beside it;
  it goes faint where it is too far from the cut to reach the skirt. Drag off the part to
  turn the view.
- **Flat side**: click a flat side to do all of it at once.

![Brushing the skirt on: orange where the brush has been, pink where there is none yet, the white circle showing the brush](docs/images/split-brush.png)

Where there is no skirt, its line shows pink. **Undo** (or Ctrl/Cmd+Z) takes back the last
stroke or side, and **Clear all** goes back to the start.

What you brushed belongs to that stretch of wall: it stays when you slide the cut along it
or swap the skirt's half. It counts only for cuts across the same axis. Set **Clicks** to
**Place cut** (or press Esc) to move the cut again. On a phone, that also brings back the
rest of the panel, **Split part** with it.

| Setting | Default | What it does |
| --- | --- | --- |
| Glue gap | 0.2 mm | Taken out at the cut to leave room for glue; 0 makes the halves meet exactly |
| Skirt height | 0.6 mm | How far the skirt stands up past the cut; 0 is a plain cut with no skirt |
| Skirt clearance | 0.2 mm | Space between the skirt and the side of the other half |
| Skirt thickness | 0.5 mm | How thick the skirt is: keep it at least one line of your nozzle |

- An outside skirt shows on the finished part. Where the other half gets wider just past
  the cut it has less room, so it is thinner there or left out, and the panel says so.
- The inside is any bore, and any space whose walls face each other: between the two walls
  of a box or tube cut lengthwise, or in a channel. It has to be wide enough that the skirt
  doesn't block it. On a solid part the panel says there is none.
- The part has to be a closed solid. Colours and slicer settings in a 3MF don't carry
  over to the halves, nor do walls you had drawn.

The geometry is `web/split.js`, tested in `tests/split.test.js`.

### The "no config, geometry only" notice

Opening the 3MF, **Bambu Studio** ("invalid config, load geometry data only") and
**PrusaSlicer** ("does not contain PrusaSlicer configuration. Only geometry was
loaded.") show a notice and import just the mesh. This is **expected and harmless** —
every slicer shows it for any geometry-only 3MF (Fusion 360, FreeCAD, even the 3MF
Consortium's own reference files). The part imports correctly oriented and sized; the
fins come in as intended. Just slice with supports off. (OrcaSlicer opens it without a
notice.)

The export ships **pure geometry with no slicer profile embedded** on purpose: baking
in a profile would silence the notice but replace whoever-opens-it's printer/filament/
print settings with ours on load, and it would have to be re-authored per slicer _and_
per slicer version — a worse trade than a one-time, benign notice on a file whose
geometry is already right. See `web/threemf.js` for the writer.

## Run it locally

The web app is vanilla ES modules — no build step. Serve it with the included dev server
(it disables caching so edits actually show up on reload):

```bash
python3 dev-server.py                      # http://localhost:8731/
python3 dev-server.py 8080                 # custom port
python3 dev-server.py --host 0.0.0.0       # reach from other devices on the LAN
```

By default the server binds to `127.0.0.1` (localhost only). Pass `--host 0.0.0.0`
to expose it to the local network — handy on a headless box like a Raspberry Pi
behind a firewall; the script prints the LAN address to open. The port is an
optional positional argument and `--help` lists every option.

### Run with Docker

```bash
docker compose pull web
docker compose up -d        # http://localhost:8731/
```

This uses the latest stable release by default.

To pin a release, add this to a `.env` file beside `docker-compose.yml`:

```env
SUPPORT_FINS_VERSION=v1.0.0
```

To build the checked-out source instead:

```bash
docker compose up --build
```

The Python prototype is the proof of concept the engine was ported from — plain mesh math,
no CAD kernel:

```bash
pip install trimesh numpy manifold3d
python3 prototype/spike_overhangs.py yourpart.stl      # what needs support
python3 prototype/spike_fins.py yourpart.stl out.stl   # add fins
python3 prototype/spike_orient.py yourpart.stl         # rank orientations
python3 prototype/spike_arrow.py yourpart.stl 0,0,-1   # load-direction scoring
```

Tests (Deno for the JS engine):

```bash
deno test --allow-read tests/
```

### Releases

`main` is staging: once Cloudflare deploys the `live` branch, every merge shows up at the
`main` preview, not on printfins.com.
A PR that changes what a user sees adds one line to `unreleased` in `web/changelog.json`.
To ship, run Actions > release > Run workflow (version empty for the next patch, or say
`1.1.0`). It stamps everything unreleased under that version, writes the landing card's
What's new list into `web/index.html`, runs the tests and pushes that as one release
commit to `main`; then it tags it, moves the `live` branch printfins.com deploys from,
attaches the plugin builds and publishes the Docker image. Fix an entry's wording on `main`
before you run it. Releases are on the
[Releases page](https://github.com/gittrahan/support-fins/releases) and the site's landing card.

## The PrusaSlicer plugin (hand-placed)

`plugins/prusa/` is a native PrusaSlicer 3.0 plugin, **Support Fins → Add a Fin**. The 3.0
plugin sandbox can't read a loaded mesh's triangles, so it can't do the automatic tool. It
drops one angled-print support fin instead: a thin triangle whose slope you set 0.2 mm under
a tilted part's underside, with one-layer tines along it (Slope Angle, Fin Height, Tine
Spacing). You place it by hand; size it with Fin Height rather than the slicer's scale tool,
which would stretch the one-layer tines. Confirmed working in PrusaSlicer 3.0 alpha11
(2026-10-02). For fins shaped to the part automatically, use the browser app. See `plugins/prusa/README.md`.

## Honest limitations

- Overhangs sitting over the _part_ rather than the plate aren't handled automatically.
  Fins attach to the bed, and a gusset off an upright side has to be placed by hand.
- Features shorter than roughly a 4 mm wall height are too short for a real fin.
- It won't pick your orientation for you. On purpose.

## Layout

```
web/         the browser app (live at printfins.com)
plugins/     slicer/CAD integrations (PrusaSlicer, OrcaSlicer, Onshape, Autodesk Fusion), the
             command line, and an MCP server for AI clients
prototype/   Python/trimesh proof of concept the engine was ported from
docs/        FIN-SPEC.md — the verified fin geometry, with sources; PLUGIN-CONFIG.md —
             every plugin setting (Orca config keys, CLI flags)
tests/       offline geometry regression suite
```

Fins are separate closed solids appended to the mesh; the slicer unions them. The whole
engine is plain mesh math with no boolean kernel, because it has to run in the browser.

## Credit

The fin technique is Slant3D's — they've evangelized designed-in supports for years.
Support Fins just automates it. `docs/FIN-SPEC.md` cites their numbers directly.

## License

MIT. The license covers this tool, not what you make with it — STLs you run through Support
Fins are entirely yours, and the output carries no license obligation.

STEP import uses [occt-import-js](https://github.com/kovacsv/occt-import-js) (Open CASCADE
compiled to WebAssembly), vendored unmodified under `web/vendor/occt-import-js-0.0.23/` with its
LGPL-2.1 license files. The browser only downloads it when you go to import a file.

Pointer picks on dense parts use [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh),
vendored unmodified under `web/vendor/three-mesh-bvh-0.9.15/` with its MIT license.

---

Free and open source. If it ever saves you a print, you can [buy me a coffee on
Ko-fi](https://ko-fi.com/matthewtrahan) ☕.

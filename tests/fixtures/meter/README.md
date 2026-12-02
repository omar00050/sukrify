# Meter OCR fixtures

The recognizer test discovers files in this folder that match:

```text
<value>_<MM>-<DD>_<H>-<MM><AM|PM>.<png|jpg|jpeg>
```

Examples:

- `136_12-02_12-29PM.jpg`
- `87_01-15_07-46AM.jpg`
- `HI_12-02_12-29PM.png`
- `LO_01-15_07-46AM.jpg`

To add a real meter photo, crop/export it so the LCD is visible, rename it with the
expected reading, and run `npm test`. Every matching fixture is decoded and the
test reports value/date/time accuracy in the console.

The committed fixtures in this folder are synthetic renders used because no real
meter photos were present in the repository. They include straight, glare,
slight-rotation, and HI/LO cases.

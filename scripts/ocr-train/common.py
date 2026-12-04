"""Shared constants for the digit model pipeline."""

CLASSES = [
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
    "-", "blank", "H", "I", "L", "O", "AM", "PM",
]
CLASS_TO_INDEX = {name: index for index, name in enumerate(CLASSES)}

# Canonical form used when reconstructing readings: the seven-segment glyphs for
# 1/I and 0/O are identical on this kind of LCD, so they compare equal.
CANONICAL = {"I": "1", "O": "0"}

SEGMENTS = {
    "0": set("abcdef"),
    "1": set("bc"),
    "2": set("abged"),
    "3": set("abgcd"),
    "4": set("fgbc"),
    "5": set("afgcd"),
    "6": set("afgedc"),
    "7": set("abc"),
    "8": set("abcdefg"),
    "9": set("abcdfg"),
    "-": set("g"),
    "blank": set(),
    "H": set("bcefg"),
    "I": set("bc"),
    "L": set("def"),
    "O": set("abcdef"),
}

INPUT_HEIGHT = 48
INPUT_WIDTH = 32
STORE_HEIGHT = 96
STORE_WIDTH = 64
NORM_MEAN = 0.5
NORM_STD = 0.5  # pixel/255 scaled to [-1, 1]

LABELS_JSON = {
    "classes": CLASSES,
    "input_height": INPUT_HEIGHT,
    "input_width": INPUT_WIDTH,
    "channels": 1,
    "normalization": {
        "type": "linear",
        "input_range": "uint8 0..255",
        "formula": "value = (pixel / 255 - 0.5) / 0.5",
        "mean": NORM_MEAN,
        "std": NORM_STD,
        "output": "softmax over classes, order = classes list",
    },
}

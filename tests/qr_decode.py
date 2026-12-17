"""Read an exported PNG using an independent decoder (system libzbar)."""
import ctypes
import ctypes.util
from io import BytesIO

from PIL import Image


def decode_png(data: bytes) -> str:
    library = ctypes.util.find_library("zbar")
    if library is None:
        raise RuntimeError("Install libzbar for optical QR decoding tests.")
    zbar = ctypes.CDLL(library)
    pointer = ctypes.c_void_p
    signatures = {
        "zbar_image_create": (pointer, []),
        "zbar_image_destroy": (None, [pointer]),
        "zbar_image_scanner_create": (pointer, []),
        "zbar_image_scanner_destroy": (None, [pointer]),
        "zbar_image_set_format": (None, [pointer, ctypes.c_ulong]),
        "zbar_image_set_size": (None, [pointer, ctypes.c_uint, ctypes.c_uint]),
        "zbar_image_set_data": (None, [pointer, pointer, ctypes.c_ulong, pointer]),
        "zbar_scan_image": (ctypes.c_int, [pointer, pointer]),
        "zbar_image_first_symbol": (pointer, [pointer]),
        "zbar_symbol_get_data": (ctypes.c_char_p, [pointer]),
    }
    for name, (result_type, input_types) in signatures.items():
        fn = getattr(zbar, name)
        fn.restype = result_type
        fn.argtypes = input_types

    with Image.open(BytesIO(data)) as source:
        pixels = source.convert("L")
    raw = ctypes.create_string_buffer(pixels.tobytes())
    scanner = zbar.zbar_image_scanner_create()
    frame = zbar.zbar_image_create()
    try:
        zbar.zbar_image_set_format(frame, int.from_bytes(b"Y800", "little"))
        zbar.zbar_image_set_size(frame, pixels.width, pixels.height)
        zbar.zbar_image_set_data(frame, raw, pixels.width * pixels.height, None)
        if zbar.zbar_scan_image(scanner, frame) != 1:
            raise ValueError("Expected exactly one readable symbol.")
        symbol = zbar.zbar_image_first_symbol(frame)
        return zbar.zbar_symbol_get_data(symbol).decode()
    finally:
        zbar.zbar_image_destroy(frame)
        zbar.zbar_image_scanner_destroy(scanner)

"""Build the V8 A/B four-zone renderer against the verified mixer ABI."""
import hashlib
import struct


def build_arms(image, source, output, run, patch):
    block = image[0x54000:0x56000]
    assert hashlib.sha256(block).hexdigest() == "e51715ee0ade9ffb363ad48e432b8dc9e73ae30eca474806f4cee574ee13feb4"
    assert struct.unpack_from("<I", image, 0x544B0) == (0x52ADB,)
    run("gcc", "-Os", "-mthumb", "-mcpu=cortex-m4", "-ffreestanding",
        "-nostdlib", "-Wl,-Ttext=0x55000,-e,livePixel", source / "arm_live.c",
        "-o", "arms.elf")
    run("objcopy", "-O", "binary", "-j", ".text", "-j", ".rodata",
        "arms.elf", "arms.bin")
    code = (output / "arms.bin").read_bytes()
    assert 0 < len(code) < 4096 and set(image[0x55000:0x56000]) == {255}
    assert "00055000 T livePixel" in run("nm", "arms.elf")
    patch(0x544B0, struct.pack("<I", 0x55001), "four-zone callback")
    patch(0x55000, code, "four-zone renderer")
    return len(code)

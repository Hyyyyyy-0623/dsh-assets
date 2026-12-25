"""Render one still frame from the currently opened .blend and report JSON metadata."""

import argparse
import bpy
import json
import os
import sys
import time
import traceback


def parse_bool(value):
    lowered = str(value).strip().lower()
    if lowered in ("1", "true", "yes", "on"):
        return True
    if lowered in ("0", "false", "no", "off"):
        return False
    raise ValueError("Invalid boolean: " + str(value))


def write_json(path, value):
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False)


def main():
    parser = argparse.ArgumentParser(description="DSH Blender still renderer")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--result", required=True)
    parser.add_argument("--format", required=True, choices=["PNG", "JPEG", "WEBP"])
    parser.add_argument("--camera", default="")
    parser.add_argument("--engine", default="")
    parser.add_argument("--frame", type=int)
    parser.add_argument("--width", type=int)
    parser.add_argument("--height", type=int)
    parser.add_argument("--samples", type=int)
    parser.add_argument("--transparent", default="")
    args = parser.parse_args(
        sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    )

    started = time.perf_counter()
    outcome = {
        "ok": False,
        "input": os.path.abspath(args.input),
        "output": os.path.abspath(args.output),
        "error": None,
        "traceback": "",
    }
    try:
        scene = bpy.context.scene
        if scene is None:
            raise RuntimeError("Blender did not open a scene from the input file.")

        if args.camera:
            camera = bpy.data.objects.get(args.camera)
            if camera is None:
                available = [
                    obj.name for obj in bpy.data.objects if obj.type == "CAMERA"
                ]
                raise RuntimeError(
                    "Camera {!r} was not found. Available cameras: {}".format(
                        args.camera, available
                    )
                )
            if camera.type != "CAMERA":
                raise RuntimeError(
                    "Object {!r} is {}, not a CAMERA.".format(
                        args.camera, camera.type
                    )
                )
            scene.camera = camera
        if scene.camera is None:
            raise RuntimeError(
                "The scene has no active camera. Add one or provide the camera parameter."
            )

        if args.engine:
            if args.engine == "CYCLES":
                try:
                    import addon_utils

                    addon_utils.enable("cycles", default_set=False, persistent=False)
                except Exception:
                    # The render below reports the real error if Cycles is unavailable.
                    pass
            scene.render.engine = args.engine

        active_engine = str(scene.render.engine)
        if active_engine == "CYCLES":
            try:
                import addon_utils

                addon_utils.enable("cycles", default_set=False, persistent=False)
            except Exception:
                pass

        if args.frame is not None:
            scene.frame_set(args.frame)
        if args.width is not None:
            scene.render.resolution_x = args.width
        if args.height is not None:
            scene.render.resolution_y = args.height
        if args.width is not None or args.height is not None:
            scene.render.resolution_percentage = 100

        if args.samples is not None:
            if active_engine == "CYCLES":
                scene.cycles.samples = args.samples
            elif active_engine == "BLENDER_EEVEE":
                scene.eevee.taa_render_samples = args.samples
            elif active_engine == "BLENDER_WORKBENCH":
                pass
            else:
                raise RuntimeError(
                    "Samples are not supported for render engine " + active_engine
                )

        image = scene.render.image_settings
        image.file_format = args.format
        if args.transparent != "":
            transparent = parse_bool(args.transparent)
            if args.format == "JPEG" and transparent:
                raise RuntimeError(
                    "JPEG does not support transparent backgrounds. Use PNG or WebP output."
                )
            scene.render.film_transparent = transparent
            if args.format in ("PNG", "WEBP"):
                image.color_mode = "RGBA" if transparent else "RGB"
        elif args.format == "JPEG":
            image.color_mode = "RGB"

        output = os.path.abspath(args.output)
        os.makedirs(os.path.dirname(output), exist_ok=True)
        scene.render.filepath = output
        scene.render.use_file_extension = False
        bpy.ops.render.render(write_still=True)

        if not os.path.isfile(output) or os.path.getsize(output) == 0:
            raise RuntimeError("Render finished without creating " + output)
        outcome.update(
            {
                "ok": True,
                "engine": active_engine,
                "width": int(scene.render.resolution_x),
                "height": int(scene.render.resolution_y),
                "frame": int(scene.frame_current),
                "camera": scene.camera.name if scene.camera else None,
                "samples": args.samples,
                "bytes": os.path.getsize(output),
            }
        )
    except BaseException as exc:
        outcome["error"] = "{}: {}".format(type(exc).__name__, exc)
        outcome["traceback"] = traceback.format_exc()
    outcome["elapsedSeconds"] = round(time.perf_counter() - started, 3)
    try:
        write_json(args.result, outcome)
    except BaseException:
        sys.stderr.write(traceback.format_exc())
        return 2
    return 0 if outcome["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

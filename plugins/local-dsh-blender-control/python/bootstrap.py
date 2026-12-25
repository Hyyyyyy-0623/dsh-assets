"""Background wrapper that runs one Python script inside Blender and reports a JSON result."""

import argparse
import bpy
import io
import json
import os
import sys
import time
import traceback


class Capture:
    """Bound captured text so a noisy Blender script cannot exhaust memory."""

    def __init__(self, limit=48000):
        self.limit = limit
        self.parts = []
        self.stored = 0
        self.total = 0
        self.encoding = "utf-8"
        self.errors = "replace"

    def write(self, value):
        text = str(value)
        self.total += len(text)
        if self.stored < self.limit:
            part = text[: self.limit - self.stored]
            self.parts.append(part)
            self.stored += len(part)
        return len(text)

    def flush(self):
        return None

    def isatty(self):
        return False

    def value(self):
        text = "".join(self.parts)
        if self.total > self.stored:
            text += "\n... [script output truncated: {} characters omitted]".format(
                self.total - self.stored
            )
        return text


def json_default(value):
    """Keep common bpy/mathutils values readable as JSON."""
    for method in ("to_dict", "to_list"):
        function = getattr(value, method, None)
        if callable(function):
            try:
                return function()
            except Exception:
                pass
    try:
        return list(value)
    except Exception:
        return repr(value)


def scene_summary():
    """Read a small, defensive summary; this runs even after a failed script."""
    result = {"blenderVersion": bpy.app.version_string}
    try:
        scene = bpy.context.scene
        if scene is not None:
            result["scene"] = scene.name
            result["frame"] = int(scene.frame_current)
            try:
                result["renderEngine"] = str(scene.render.engine)
            except Exception:
                pass
            try:
                result["resolution"] = [
                    int(scene.render.resolution_x),
                    int(scene.render.resolution_y),
                ]
            except Exception:
                pass
            try:
                result["camera"] = (
                    scene.camera.name if scene.camera is not None else None
                )
            except Exception:
                pass
        objects = list(bpy.data.objects)
        result["objectCount"] = len(objects)
        result["objects"] = [
            {"name": obj.name, "type": obj.type} for obj in objects[:60]
        ]
        if len(objects) > 60:
            result["objectsTruncated"] = True
    except Exception as exc:
        result["summaryError"] = repr(exc)
    try:
        result["file"] = bpy.data.filepath or None
    except Exception:
        pass
    return result


def write_result(path, result):
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, default=json_default)


def main():
    parser = argparse.ArgumentParser(description="DSH Blender script runner")
    parser.add_argument("--script", required=True)
    parser.add_argument("--result", required=True)
    parser.add_argument("--save", default="")
    args = parser.parse_args(
        sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    )

    started = time.perf_counter()
    outcome = {
        "ok": False,
        "script": os.path.abspath(args.script),
        "result": None,
        "stdout": "",
        "stderr": "",
        "traceback": "",
        "error": None,
    }
    namespace = {}
    capture_out = Capture()
    capture_err = Capture()
    previous_out, previous_err = sys.stdout, sys.stderr
    success = False
    exit_status = 1

    try:
        with open(args.script, "rb") as handle:
            source = handle.read()
        code = compile(source, os.path.abspath(args.script), "exec")
        namespace = {
            "__name__": "__main__",
            "__file__": os.path.abspath(args.script),
            "__package__": None,
            "__builtins__": __builtins__,
        }
        sys.stdout = capture_out
        sys.stderr = capture_err
        exec(code, namespace, namespace)
        success = True
        exit_status = 0
    except SystemExit as exc:
        if exc.code in (None, 0):
            success = True
            exit_status = 0
        else:
            outcome["error"] = {
                "type": "SystemExit",
                "message": str(exc.code),
            }
    except BaseException as exc:
        outcome["error"] = {
            "type": type(exc).__name__,
            "message": str(exc),
        }
        outcome["traceback"] = traceback.format_exc()
    finally:
        sys.stdout = previous_out
        sys.stderr = previous_err

    outcome["stdout"] = capture_out.value()
    outcome["stderr"] = capture_err.value()

    if "RESULT" in namespace:
        value = namespace.get("RESULT")
        try:
            json.dumps(value)
            outcome["result"] = value
        except Exception:
            outcome["result"] = repr(value)
            outcome["resultNote"] = (
                "RESULT was not JSON-serializable and was converted with repr()."
            )

    if success and args.save:
        try:
            saved_to = os.path.abspath(args.save)
            os.makedirs(os.path.dirname(saved_to), exist_ok=True)
            bpy.ops.wm.save_as_mainfile(filepath=saved_to, check_existing=False)
            if not os.path.isfile(saved_to) or os.path.getsize(saved_to) == 0:
                raise RuntimeError("save_as_mainfile did not create " + saved_to)
            outcome["savedFile"] = saved_to
            outcome["savedBytes"] = os.path.getsize(saved_to)
        except BaseException as exc:
            success = False
            exit_status = 1
            outcome["error"] = {
                "type": type(exc).__name__,
                "message": str(exc),
            }
            outcome["traceback"] = traceback.format_exc()

    outcome["ok"] = success
    outcome["durationMs"] = round((time.perf_counter() - started) * 1000, 2)
    outcome["summary"] = scene_summary()
    try:
        write_result(args.result, outcome)
    except BaseException:
        sys.stderr.write(traceback.format_exc())
        return 2
    return exit_status


if __name__ == "__main__":
    raise SystemExit(main())

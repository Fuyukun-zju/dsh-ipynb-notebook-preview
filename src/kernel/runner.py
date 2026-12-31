#!/usr/bin/env python3
"""Notebook cell executor used by dsh-ipynb-notebook-preview.

Speaks a JSON-lines protocol over stdin/stdout.  Protocol lines are prefixed
with an ASCII record separator so stray C-level stdout writes cannot corrupt
the framing.  Execution prefers an embedded IPython shell when the selected
interpreter has IPython installed and falls back to a standard-library runner.
"""

import ast
import base64
import builtins
import importlib.util
import io
import json
import os
import queue
import sys
import threading
import traceback
from types import ModuleType

SENTINEL = "\x1e"
RUNNER_PATH = os.path.abspath(__file__)

raw_stdin = sys.stdin
protocol_out = sys.stdout
protocol_lock = threading.Lock()

_current_execution_id = None
_current_count = 0


def emit(event):
    try:
        payload = json.dumps(event, ensure_ascii=False, default=str)
    except Exception:
        payload = json.dumps({
            "type": "stream",
            "name": "stderr",
            "text": "[runner] failed to serialize an event\n",
        })
    line = SENTINEL + payload + "\n"
    with protocol_lock:
        try:
            protocol_out.write(line)
            protocol_out.flush()
        except Exception:
            pass


def _set_active(request_id, count):
    global _current_execution_id, _current_count
    _current_execution_id = request_id
    _current_count = count


def _clear_active():
    global _current_execution_id
    _current_execution_id = None


class StreamWriter(io.TextIOBase):
    def __init__(self, name):
        self._name = name
        self._buffer = ""
        self._lock = threading.Lock()

    @property
    def encoding(self):
        return "utf-8"

    def isatty(self):
        return False

    def writable(self):
        return True

    def readable(self):
        return False

    def write(self, text):
        if not isinstance(text, str):
            text = str(text)
        with self._lock:
            self._buffer += text
            while "\n" in self._buffer:
                line, self._buffer = self._buffer.split("\n", 1)
                emit({"type": "stream", "id": _current_execution_id, "name": self._name, "text": line + "\n"})
            if len(self._buffer) >= 8192:
                self._flush_locked()
        return len(text)

    def _flush_locked(self):
        if self._buffer:
            text = self._buffer
            self._buffer = ""
            emit({"type": "stream", "id": _current_execution_id, "name": self._name, "text": text})

    def flush(self):
        with self._lock:
            self._flush_locked()

    @property
    def buffer(self):
        return _BinaryWriter(self)


class _BinaryWriter:
    def __init__(self, text_writer):
        self._text_writer = text_writer

    def write(self, data):
        if isinstance(data, (bytes, bytearray)):
            data = bytes(data).decode("utf-8", "replace")
        return self._text_writer.write(data)

    def flush(self):
        self._text_writer.flush()


class UnsupportedInput(io.TextIOBase):
    def readable(self):
        return True

    def isatty(self):
        return False

    def _fail(self):
        raise RuntimeError("交互式输入（input()）在 Notebook 预览中不受支持。")

    def read(self, *args, **kwargs):
        self._fail()

    def readline(self, *args, **kwargs):
        self._fail()


def _unsupported_input(*args, **kwargs):
    raise RuntimeError("交互式输入（input()）在 Notebook 预览中不受支持。")


stdout_writer = StreamWriter("stdout")
stderr_writer = StreamWriter("stderr")
sys.stdout = stdout_writer
sys.stderr = stderr_writer
sys.__stdout__ = stdout_writer
sys.__stderr__ = stderr_writer
sys.stdin = UnsupportedInput()
sys.__stdin__ = sys.stdin
builtins.input = _unsupported_input


def _call_repr(obj, method_name, mime, data, metadata):
    method = getattr(obj, method_name, None)
    if not callable(method):
        return
    try:
        value = method()
    except Exception:
        return
    if value is None:
        return
    if isinstance(value, tuple) and len(value) == 2 and isinstance(value[1], dict):
        value, extra_meta = value
        if extra_meta:
            metadata.update(extra_meta)
    if mime in ("image/png", "image/jpeg"):
        if isinstance(value, (bytes, bytearray)):
            data[mime] = base64.b64encode(bytes(value)).decode("ascii")
            return
        if isinstance(value, str):
            data[mime] = value
            return
        return
    if isinstance(value, (bytes, bytearray)):
        try:
            value = bytes(value).decode("utf-8")
        except Exception:
            return
    if mime == "application/json":
        data[mime] = value
    elif isinstance(value, str):
        data[mime] = value


def _normalize_mime_data(data):
    normalized = {}
    for key, value in (data or {}).items():
        if not isinstance(key, str):
            continue
        if key in ("image/png", "image/jpeg"):
            if isinstance(value, (bytes, bytearray)):
                normalized[key] = base64.b64encode(bytes(value)).decode("ascii")
            elif isinstance(value, str):
                normalized[key] = value
        elif key == "image/svg+xml":
            if isinstance(value, (bytes, bytearray)):
                try:
                    value = bytes(value).decode("utf-8")
                except Exception:
                    continue
            if isinstance(value, str):
                normalized[key] = value
        elif isinstance(value, (bytes, bytearray)):
            try:
                normalized[key] = bytes(value).decode("utf-8")
            except Exception:
                continue
        else:
            normalized[key] = value
    return normalized


def mime_bundle(obj):
    data = {}
    metadata = {}
    try:
        data["text/plain"] = repr(obj)
    except Exception:
        data["text/plain"] = "<unprintable>"
    bundle_method = getattr(obj, "_repr_mimebundle_", None)
    if callable(bundle_method):
        try:
            result = bundle_method()
            if isinstance(result, tuple) and len(result) == 2:
                extra, extra_meta = result
                if isinstance(extra, dict):
                    data.update(extra)
                if isinstance(extra_meta, dict):
                    metadata.update(extra_meta)
            elif isinstance(result, dict):
                data.update(result)
        except Exception:
            pass
    for method_name, mime in (
        ("_repr_html_", "text/html"),
        ("_repr_markdown_", "text/markdown"),
        ("_repr_svg_", "image/svg+xml"),
        ("_repr_png_", "image/png"),
        ("_repr_jpeg_", "image/jpeg"),
        ("_repr_json_", "application/json"),
    ):
        if mime not in data:
            _call_repr(obj, method_name, mime, data, metadata)
    return _normalize_mime_data(data), metadata


def display(*objs, **kwargs):
    raw = bool(kwargs.get("raw", False))
    for obj in objs:
        if raw and isinstance(obj, dict):
            data = _normalize_mime_data(obj)
            metadata = {}
        elif isinstance(obj, dict) and obj and all(isinstance(key, str) and "/" in key for key in obj):
            data = _normalize_mime_data(obj)
            metadata = {}
        else:
            data, metadata = mime_bundle(obj)
        emit({
            "type": "display_data",
            "id": _current_execution_id,
            "data": data,
            "metadata": metadata,
        })


def clear_output(wait=False):
    emit({"type": "clear_output", "id": _current_execution_id, "wait": bool(wait)})


class HTML:
    def __init__(self, data):
        self.data = data

    def _repr_html_(self):
        return self.data

    def __repr__(self):
        return self.data


class Markdown:
    def __init__(self, data):
        self.data = data

    def _repr_markdown_(self):
        return self.data

    def __repr__(self):
        return self.data


class SVG:
    def __init__(self, data):
        self.data = data

    def _repr_svg_(self):
        return self.data

    def __repr__(self):
        return self.data


class JSON:
    def __init__(self, data):
        self.data = data

    def _repr_json_(self):
        return self.data

    def __repr__(self):
        return repr(self.data)


class Image:
    def __init__(self, data=None, url=None, filename=None, format=None, width=None, height=None):
        self.width = width
        self.height = height
        raw = None
        source_name = filename
        if filename is not None and data is None and url is None:
            try:
                with open(os.path.expanduser(filename), "rb") as handle:
                    raw = handle.read()
            except Exception:
                raw = None
        elif isinstance(data, (bytes, bytearray)):
            raw = bytes(data)
        elif isinstance(data, str):
            raw = data
        if raw is None:
            self._text = url or filename or ""
            return
        fmt = (format or "").lower()
        if not fmt and isinstance(source_name, str):
            ext = os.path.splitext(source_name)[1].lower().lstrip(".")
            if ext in ("png", "jpg", "jpeg", "gif", "webp", "svg"):
                fmt = "jpeg" if ext == "jpg" else ext
        if not fmt and isinstance(raw, (bytes, bytearray)):
            if raw[:8] == b"\x89PNG\r\n\x1a\n":
                fmt = "png"
            elif raw[:2] == b"\xff\xd8":
                fmt = "jpeg"
        if isinstance(raw, (bytes, bytearray)):
            b64 = base64.b64encode(bytes(raw)).decode("ascii")
            if fmt == "png":
                self._mime = "image/png"
                self._payload = b64
            else:
                self._mime = "image/jpeg"
                self._payload = b64
        else:
            if fmt == "svg":
                self._mime = "image/svg+xml"
                self._payload = raw
            else:
                self._mime = "image/png" if fmt == "png" else "image/jpeg"
                self._payload = raw

    def _repr_png_(self):
        return self._payload if getattr(self, "_mime", "") == "image/png" else None

    def _repr_jpeg_(self):
        return self._payload if getattr(self, "_mime", "") == "image/jpeg" else None

    def _repr_svg_(self):
        return self._payload if getattr(self, "_mime", "") == "image/svg+xml" else None

    def __repr__(self):
        return "<IPython.core.display.Image object>"


def display_html(data, raw=False, **kwargs):
    display(HTML(data) if not raw else {"text/html": data})


def display_markdown(data, raw=False, **kwargs):
    display(Markdown(data) if not raw else {"text/markdown": data})


def display_svg(data, raw=False, **kwargs):
    display(SVG(data) if not raw else {"image/svg+xml": data})


def display_json(data, raw=False, **kwargs):
    display(JSON(data))


def display_png(data=None, **kwargs):
    display(Image(data=data, format="png", **kwargs))


def display_jpeg(data=None, **kwargs):
    display(Image(data=data, format="jpeg", **kwargs))


def _install_ipython_shim():
    if "IPython" in sys.modules:
        return
    try:
        if importlib.util.find_spec("IPython") is not None:
            return
    except Exception:
        pass
    ipy = ModuleType("IPython")
    display_mod = ModuleType("IPython.display")
    core = ModuleType("IPython.core")
    core_display = ModuleType("IPython.core.display")
    for module in (display_mod, core_display):
        module.display = display
        module.clear_output = clear_output
        module.HTML = HTML
        module.Markdown = Markdown
        module.SVG = SVG
        module.JSON = JSON
        module.Image = Image
        module.display_html = display_html
        module.display_markdown = display_markdown
        module.display_svg = display_svg
        module.display_json = display_json
        module.display_png = display_png
        module.display_jpeg = display_jpeg
    core.display = core_display
    ipy.display = display_mod
    ipy.core = core
    sys.modules["IPython"] = ipy
    sys.modules["IPython.display"] = display_mod
    sys.modules["IPython.core"] = core
    sys.modules["IPython.core.display"] = core_display


def format_user_traceback(exc_type, exc_value, tb):
    frames = traceback.extract_tb(tb) if tb is not None else []

    def is_internal(filename):
        normalized = filename.replace("\\", "/")
        if os.path.abspath(filename) == RUNNER_PATH:
            return True
        return "/site-packages/IPython/" in normalized or "/IPython/core/" in normalized

    filtered = [frame for frame in frames if not is_internal(frame.filename)]
    try:
        lines = traceback.format_list(filtered)
        lines.extend(traceback.format_exception_only(exc_type, exc_value))
        return lines
    except Exception:
        return ["%s: %s\n" % (exc_type.__name__, exc_value)]


def emit_error(exc_type, exc_value, tb):
    emit({
        "type": "error",
        "id": _current_execution_id,
        "ename": getattr(exc_type, "__name__", "Error"),
        "evalue": str(exc_value),
        "traceback": format_user_traceback(exc_type, exc_value, tb),
    })


def capture_matplotlib():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return
    try:
        fignums = list(plt.get_fignums())
    except Exception:
        return
    for number in fignums:
        try:
            figure = plt.figure(number)
            buffer = io.BytesIO()
            figure.savefig(buffer, format="png", bbox_inches="tight")
            payload = buffer.getvalue()
            if payload:
                emit({
                    "type": "display_data",
                    "id": _current_execution_id,
                    "data": {"image/png": base64.b64encode(payload).decode("ascii")},
                    "metadata": {},
                })
        except Exception:
            continue
    try:
        plt.close("all")
    except Exception:
        pass


def _plain_namespace():
    namespace = {
        "__name__": "__main__",
        "__doc__": None,
        "__package__": None,
        "__loader__": None,
        "__spec__": None,
        "display": display,
        "clear_output": clear_output,
    }
    builtins.display = display
    builtins.clear_output = clear_output
    return namespace


def run_plain(code, namespace):
    tree = ast.parse(code, "<cell>", "exec")
    last = None
    if tree.body and isinstance(tree.body[-1], ast.Expr):
        last = tree.body.pop()
    if tree.body:
        module = ast.Module(body=tree.body, type_ignores=[])
        ast.fix_missing_locations(module)
        exec(compile(module, "<cell>", "exec"), namespace, namespace)
    if last is not None:
        expression = ast.Expression(body=last.value)
        ast.fix_missing_locations(expression)
        value = eval(compile(expression, "<cell>", "eval"), namespace, namespace)
        if value is not None:
            namespace["_"] = value
            data, metadata = mime_bundle(value)
            emit({
                "type": "execute_result",
                "id": _current_execution_id,
                "data": data,
                "metadata": metadata,
                "execution_count": _current_count,
            })


def run_plain_cell(code, namespace):
    try:
        run_plain(code, namespace)
        return "ok"
    except BaseException as exc:
        emit_error(type(exc), exc, exc.__traceback__)
        return "error"


class IpythonRunner:
    def __init__(self):
        from IPython.core.interactiveshell import InteractiveShell
        from IPython.core.displaypub import DisplayPublisher
        from IPython.core.displayhook import DisplayHook

        runner = self

        class CapturePublisher(DisplayPublisher):
            def __init__(self):
                super().__init__()
                self.published = False

            def publish(self, data, metadata=None, source=None, **kwargs):
                normalized = _normalize_mime_data(data or {})
                is_result = isinstance(source, str) and "displayhook" in source
                event = {
                    "type": "execute_result" if is_result else "display_data",
                    "id": _current_execution_id,
                    "data": normalized,
                    "metadata": metadata or {},
                }
                if is_result:
                    event["execution_count"] = _current_count
                self.published = True
                emit(event)

            def clear_output(self, wait=False):
                emit({"type": "clear_output", "id": _current_execution_id, "wait": bool(wait)})

        class CaptureDisplayHook(DisplayHook):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, **kwargs)
                self.result_published = False

            def start_displayhook(self):
                return None

            def write_output_prompt(self):
                return None

            def write_format_data(self, format_dict, md_dict=None):
                data = _normalize_mime_data(format_dict or {})
                self.result_published = True
                emit({
                    "type": "execute_result",
                    "id": _current_execution_id,
                    "data": data,
                    "metadata": md_dict or {},
                    "execution_count": _current_count,
                })

            def finish_displayhook(self):
                return None

            def log_output(self, format_dict):
                return None

        self.shell = InteractiveShell.instance()
        try:
            self.shell.colors = "NoColor"
        except Exception:
            pass
        self.publisher = CapturePublisher()
        self.shell.display_pub = self.publisher
        self.hook = CaptureDisplayHook(parent=self.shell, shell=self.shell, cache_size=self.shell.cache_size)
        self.shell.displayhook = self.hook
        try:
            self.shell.display_trap.hook = self.hook
        except Exception:
            pass

    def execute(self, code):
        self.publisher.published = False
        self.hook.result_published = False
        captured = {}
        original_showtraceback = getattr(self.shell, "showtraceback", None)
        original_show_internal = getattr(self.shell, "_showtraceback", None)

        def showtraceback(*args, **kwargs):
            etype, evalue, tb = sys.exc_info()
            if etype is not None:
                captured["error"] = (etype, evalue, tb)
            return None

        def show_internal(*args, **kwargs):
            etype, evalue, tb = sys.exc_info()
            if etype is not None:
                captured["error"] = (etype, evalue, tb)
            return None

        if callable(original_showtraceback):
            try:
                self.shell.showtraceback = showtraceback
            except Exception:
                original_showtraceback = None
        if callable(original_show_internal):
            try:
                self.shell._showtraceback = show_internal
            except Exception:
                original_show_internal = None
        result = None
        try:
            result = self.shell.run_cell(code, store_history=True, silent=False)
        finally:
            if callable(original_showtraceback):
                try:
                    self.shell.showtraceback = original_showtraceback
                except Exception:
                    pass
            if callable(original_show_internal):
                try:
                    self.shell._showtraceback = original_show_internal
                except Exception:
                    pass
        error = captured.get("error")
        if error is None and result is not None:
            exception = getattr(result, "error_before_exec", None) or getattr(result, "error_in_exec", None)
            if exception is not None:
                error = (type(exception), exception, getattr(exception, "__traceback__", None))
        if error is not None:
            emit_error(error[0], error[1], error[2])
            return "error"
        value = getattr(result, "result", None)
        if value is not None and not self.hook.result_published:
            data, metadata = mime_bundle(value)
            emit({
                "type": "execute_result",
                "id": _current_execution_id,
                "data": data,
                "metadata": metadata,
                "execution_count": _current_count,
            })
        return "ok"


def create_runner():
    try:
        return "ipython", IpythonRunner()
    except Exception:
        _install_ipython_shim()
        return "plain", None


def main():
    _install_ipython_shim()
    mode, ipython_runner = create_runner()
    namespace = None if ipython_runner is not None else _plain_namespace()
    if ipython_runner is not None:
        builtins.display = display
        builtins.clear_output = clear_output
    emit({
        "type": "ready",
        "mode": mode,
        "python": sys.version.split()[0],
        "executable": sys.executable,
    })

    requests = queue.Queue()
    state = {"executing": False, "shutdown": False}

    def reader():
        try:
            for line in raw_stdin:
                line = line.strip()
                if not line:
                    continue
                try:
                    message = json.loads(line)
                except Exception:
                    continue
                kind = message.get("type")
                if kind == "execute":
                    requests.put(message)
                elif kind == "interrupt":
                    if state["executing"]:
                        import _thread
                        _thread.interrupt_main()
                elif kind == "shutdown":
                    state["shutdown"] = True
                    if state["executing"]:
                        import _thread
                        _thread.interrupt_main()
                    requests.put({"type": "shutdown"})
                    return
        finally:
            requests.put({"type": "shutdown"})

    threading.Thread(target=reader, name="ipynb-control", daemon=True).start()

    count = 0
    while True:
        try:
            request = requests.get()
        except KeyboardInterrupt:
            continue
        if request.get("type") == "shutdown" or state["shutdown"]:
            break
        request_id = request.get("id")
        code = request.get("code")
        if not isinstance(code, str):
            code = ""
        count += 1
        _set_active(request_id, count)
        try:
            stdout_writer.flush()
            stderr_writer.flush()
        except Exception:
            pass
        emit({"type": "started", "id": request_id, "execution_count": count})
        state["executing"] = True
        status = "ok"
        try:
            if ipython_runner is None:
                status = run_plain_cell(code, namespace)
            else:
                status = ipython_runner.execute(code)
        except BaseException as exc:
            status = "error"
            emit_error(type(exc), exc, exc.__traceback__)
        finally:
            state["executing"] = False
            try:
                stdout_writer.flush()
            except Exception:
                pass
            try:
                stderr_writer.flush()
            except Exception:
                pass
            try:
                capture_matplotlib()
            except Exception:
                pass
            emit({"type": "done", "id": request_id, "status": status, "execution_count": count})
            _clear_active()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass

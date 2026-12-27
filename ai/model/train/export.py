"""Export a Reader to int8 ONNX. Usage: export.py <base> <out.onnx> [checkpoint.pt]. Owner: Liang."""
import sys, os
import torch
from onnxruntime.quantization import quantize_dynamic, QuantType
from arch import Reader, Exported


def export(base: str, out: str, ckpt: str | None = None):
    r = Reader(base, pretrained=ckpt is None)
    if ckpt:
        r.load_state_dict(torch.load(ckpt, map_location="cpu"))
    m = Exported(r).eval()
    ids = torch.ones(1, 16, dtype=torch.long)
    mask = torch.ones(1, 16, dtype=torch.long)
    fp32 = out.replace(".onnx", ".fp32.onnx")
    torch.onnx.export(m, (ids, mask), fp32, input_names=["input_ids", "attention_mask"], output_names=["intent", "flags", "tags"],
                      dynamic_axes={"input_ids": {0: "b", 1: "n"}, "attention_mask": {0: "b", 1: "n"}, "tags": {0: "b", 1: "n"}},
                      opset_version=17, dynamo=False)
    quantize_dynamic(fp32, out, weight_type=QuantType.QUInt8 if os.environ.get("QU8") else QuantType.QInt8)
    os.remove(fp32)
    print(out, os.path.getsize(out) // 1024, "KB")


if __name__ == "__main__":
    export(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)

"""Adds Ananya's voice to a copy of the speech model, as the stored voice "Ananya".

    pip install gguf numpy
    python add_voice.py mmproj-ZONOS3-Mini-F32.gguf ananya.npy mmproj-her.gguf

ananya.npy is all there is to her voice: one row of 1,024 numbers that the model's own speaker
encoder made from the 15 second clip she was generated with (OpenArt, 2026-12-28). Nobody real
speaks in it. Stored like this, she starts to speak at once; sent as a clip, it took 8 seconds.
"""

import sys

import numpy as np
from gguf import GGUFReader, GGUFValueType, GGUFWriter

source, row, target = sys.argv[1:]
model, her = GGUFReader(source), np.load(row)[0].astype(np.float32)
out = GGUFWriter(target, model.fields["general.architecture"].contents())
for field in model.fields.values():
    if field.name == "general.architecture" or field.name.startswith("GGUF."):
        continue
    value = "Ananya" if field.name == "clip.gen.audio.default_voice" else field.contents()
    is_list = field.types[0] == GGUFValueType.ARRAY
    out.add_key_value(field.name, value, field.types[0], field.types[-1] if is_list else None)
for t in model.tensors:
    out.add_tensor_info(t.name, t.data.shape, t.data.dtype, t.data.nbytes, t.tensor_type)
out.add_tensor_info("voice.Ananya", her.shape, her.dtype, her.nbytes)
out.write_header_to_file()
out.write_kv_data_to_file()
out.write_ti_data_to_file()
for t in model.tensors:
    out.write_tensor_data(t.data)
out.write_tensor_data(her)
out.close()

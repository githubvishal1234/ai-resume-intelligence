# Ananya's voice: llama.cpp with the ZONOS3-Mini speech model (Apache 2.0) and her voice in it.
# Everything downloaded is pinned by its checksum. About 2 GB. See README.md.
FROM python:3.12-slim AS model
RUN pip install --no-cache-dir gguf==0.19.0 "numpy<3"
WORKDIR /model
ADD --checksum=sha256:60568efc88e2f9231f4f5c061e246421f575986642d72ab9ae68f77d6cf76be4 \
    https://huggingface.co/ggml-org/ZONOS3-Mini-GGUF/resolve/932e429e3c75b5eda8325bf9c21f6c3d2b3059e2/ZONOS3-Mini-Q8_0.gguf q8.gguf
ADD --checksum=sha256:aeeb92325b4b6927bef656390b78e1246148065f947d8b59c2663557a809414d \
    https://huggingface.co/ggml-org/ZONOS3-Mini-GGUF/resolve/932e429e3c75b5eda8325bf9c21f6c3d2b3059e2/mmproj-ZONOS3-Mini-F32.gguf mmproj.gguf
COPY add_voice.py ananya.npy ./
RUN python add_voice.py mmproj.gguf ananya.npy mmproj-her.gguf

FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends curl libgomp1 libssl3 && rm -rf /var/lib/apt/lists/*
ADD --checksum=sha256:910db3430bca5f117d9e559f05e361923911def07921426b2fb33f7c6d02b568 \
    https://github.com/ggml-org/llama.cpp/releases/download/b13743/llama-b13743-bin-ubuntu-x64.tar.gz /tmp/engine.tar.gz
RUN mkdir /engine && tar xzf /tmp/engine.tar.gz -C /engine --strip-components=1 && rm /tmp/engine.tar.gz
COPY --from=model /model/q8.gguf /model/mmproj-her.gguf /model/
RUN useradd --system --uid 10001 voice
USER voice
EXPOSE 9931
CMD ["/engine/llama-server", "-m", "/model/q8.gguf", "-mm", "/model/mmproj-her.gguf", "-t", "4", "-np", "1", "-c", "2048", "-b", "128", "-ub", "64", "--no-warmup", "--host", "0.0.0.0", "--port", "9931"]

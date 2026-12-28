# Starts Ananya's voice on this PC (README.md). Keep the window open; Ctrl+C stops it.
$var = Join-Path $PSScriptRoot "var"
& "$var\engine\llama-server.exe" -m "$var\q8.gguf" -mm "$var\mmproj-her.gguf" -t 4 --host 127.0.0.1 --port 9931

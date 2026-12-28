# Starts Ananya's voice on this PC (README.md). Keep the window open; Ctrl+C stops it.
# An NVIDIA card makes it nearly twice as fast and leaves the processor free for her picture.
$var = Join-Path $PSScriptRoot "var"
$engine = "$var\engine\llama-server.exe"
$where = @("-t", "4")
# One short sentence at a time. The usual warm-up would take 1.3 GB more, for hearing voices.
$lean = @("-np", "1", "-c", "2048", "-b", "128", "-ub", "64", "--no-warmup")
if (Test-Path "$var\engine-gpu\llama-server.exe") {
    $card = & "$var\engine-gpu\llama-server.exe" --list-devices | Select-String "(\w+): NVIDIA" | Select-Object -First 1
    if ($card) {
        $engine = "$var\engine-gpu\llama-server.exe"
        $where = @("-t", "2", "-ngl", "99", "--device", $card.Matches[0].Groups[1].Value)
    }
}
# The first sentences on a card take up to 10 seconds each, so say some before anyone listens.
$warm = Start-Job {
    $line = "Use STAR: the situation, your task, the actions you took yourself, and the result."
    foreach ($text in "Good luck!", "What is your biggest weakness?", "The job asks for it, but your resume only lists it.", $line, "$line $line") {
        $body = @{ input = $text; voice = "Ananya"; lang = "en"; seed = 1; speed = 0.92 } | ConvertTo-Json
        for ($try = 0; $try -lt 60; $try++) {
            try { Invoke-WebRequest "http://127.0.0.1:9931/tts" -Method Post -ContentType "application/json" -Body $body -UseBasicParsing | Out-Null; break } catch { Start-Sleep 1 }
        }
    }
}
try { & $engine -m "$var\q8.gguf" -mm "$var\mmproj-her.gguf" @where @lean --host 127.0.0.1 --port 9931 }
finally { Remove-Job $warm -Force }

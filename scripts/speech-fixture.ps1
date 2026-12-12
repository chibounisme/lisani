$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech
$speech = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
  $english = $speech.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq "en" } | Select-Object -First 1
  if (!$english) { throw "Install an English speech voice for the local fixture." }
  $speech.SelectVoice($english.VoiceInfo.Name)
  $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000, "Sixteen", "Mono")
  $speech.SetOutputToWaveFile($env:LISANI_TEST_WAV, $format)
  $speech.Speak($env:LISANI_PHRASE)
} finally { $speech.Dispose() }

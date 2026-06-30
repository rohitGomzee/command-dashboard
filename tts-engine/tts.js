// TTS Engine — Windows SAPI wrapper that produces WAV bytes
// Spawned by /api/jarvis/tts route
// Usage: node tts.js "text to speak" [voice-name] [output-path]

const path = require('path');

// Try to load node-windows-sapi or fall back to PowerShell
async function generateWav(text, voiceName = 'Microsoft Zira Desktop', outputPath) {
  // Use PowerShell with System.Speech to generate WAV
  const psScript = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = $synth.GetInstalledVoices() | Where-Object { $_.Enabled }
$voice = $voices | Where-Object { $_.VoiceInfo.Name -eq '${voiceName.replace(/'/g, "''")}' }
if (-not $voice) { $voice = $voices | Select-Object -First 1 }
$synth.SelectVoice($voice.VoiceInfo.Name)
$synth.SetOutputToWaveFile('${outputPath.replace(/'/g, "''")}')
$synth.Speak('${text.replace(/'/g, "''").replace(/\n/g, ' ')}')
$synth.Dispose()
Write-Output "OK"
`;
  const { execFile } = require('child_process');
  const { promisify } = require('util');
  const execFileAsync = promisify(execFile);

  await execFileAsync('powershell', ['-NoProfile', '-Command', psScript], {
    timeout: 30000,
    windowsHide: true,
  });
}

if (require.main === module) {
  const text = process.argv[2];
  const voiceName = process.argv[3] || 'Microsoft Zira Desktop';
  const outputPath = process.argv[4] || path.join(require('os').tmpdir(), `jarvis-tts-${Date.now()}.wav`);

  if (!text) {
    console.error('Usage: node tts.js <text> [voice] [output-path]');
    process.exit(1);
  }

  generateWav(text, voiceName, outputPath)
    .then(() => {
      process.stdout.write(outputPath);
    })
    .catch(err => {
      console.error('TTS failed:', err.message);
      process.exit(1);
    });
}

module.exports = { generateWav };

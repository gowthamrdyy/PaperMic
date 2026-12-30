<div align="center">
  <img src="Studio/public/icon.png" width="92" alt="">
  <h1>PaperMic</h1>
  <p><strong>Your words. Your voice.</strong></p>
  <p>తెలుగు · தமிழ் · മലയാളം</p>
  <p><a href="https://papermic-studio.vercel.app"><strong>Visit the studio</strong></a> · <a href="https://github.com/gowthamrdyy/PaperMic/releases/latest/download/PaperMic-arm64.dmg"><strong>Download for Mac</strong></a> · <a href="https://github.com/gowthamrdyy/PaperMic/releases/latest">Release notes & checksums</a></p>
  <p>Apple Silicon · macOS 14+ · Windows x64 preview</p>
</div>

![PaperMic text to speech studio](docs/speech.png)

## Your first narration

Start with a short passage in Telugu, Tamil or Malayalam. PaperMic runs speech synthesis on your computer. A saved voice pairs a recording with its exact words, so you can come back tomorrow and narrate another chapter.

**Upgrading from Padutha Theyaga?** Quit the old app, install PaperMic manually and open your Library. PaperMic reads your existing data in place. Old versions do not auto-update.

1. Request [IndicF5 access](https://huggingface.co/ai4bharat/IndicF5) on your own account. Create a [read token](https://huggingface.co/settings/tokens) with access to the gated model. Enter it only in the local app under **Download models** and choose **IndicF5**. The app passes it to the download process without saving it in your profile. Model setup loads code from a pinned AI4Bharat revision.
2. Record 5–10 seconds of clear speech. In **Words in your recording**, transcribe exactly what you said. Save your profile in **My voices**.
3. Enter different text in **Your script** and generate speech. For an existing voice without a transcript, fill in the recorded words before generating. The voice is conditioned on the recording each time. No training is required.
4. Download your WAV or MP3 from **Library**. Only use voices you have explicit permission to clone.

## What would you like to make?

| Studio mode | Start with | What happens |
| --- | --- | --- |
| **Song cover** · Preview | A song with vocals and your voice sample | The app separates the lead vocal, converts its voice and mixes it back with the accompaniment. The original performance guides timing and melody. |
| **Text to speech** | A script and a short recording | Choose Telugu, Tamil or Malayalam to narrate the script in your voice. |
| **Voice changer** · In development | A solo vocal or spoken recording | Convert the voice directly. A clean recording with little room echo works best. |

## Windows x64 preview

[Download the Windows ZIP](https://github.com/gowthamrdyy/PaperMic/releases/download/v1.2.0/PaperMic-Windows-x64.zip) · [Windows setup](WINDOWS.md). Requires Python 3.12 x64. This CPU preview launches in your browser. Windows runtime testing is pending.

## Mac setup and first take

1. Download the DMG and the matching `SHA256SUMS.txt` from the [same release](https://github.com/gowthamrdyy/PaperMic/releases/latest). With both in Downloads, run `cd ~/Downloads && grep PaperMic-arm64.dmg SHA256SUMS.txt | shasum -a 256 -c -`. Look for **OK**.
2. Open the disk image and drag **PaperMic** into **Applications**. The app is locally signed and has no Apple notarization. macOS may block launch. Only proceed if you trust the source.
3. Open **Download models** in the top bar. Keep the app open during installation. Choose the pack that fits your first project.
4. Record **5–20 seconds** of your voice in a quiet room, without music. Save it in **My voices** to reuse it.

| Model pack | Approximate download |
| --- | ---: |
| Covers and voice conversion | 2.83 GB |
| Speech | 1.46 GB |
| Both | 4.28 GB |

Allow about **10 GB of free space** for installation and processing. The installer verifies the [cover files](Studio/models.json) and the [IndicF5 checkpoint](Studio/indic.py). Reopen the models panel to resume interrupted downloads.

## Song cover preview

![Song cover and voice selection](docs/studio.png)

Singing can sound different from the reference. The optional **Closer** mode compares two takes for vocal similarity and takes longer.

Drop an MP3, WAV, M4A or FLAC file up to 150 MB into **Source song**. Choose a 15-second section with one clear singer. Listen for the words and the balance between voice and instruments. Open **Mix settings** to adjust the levels. Pitch changes affect the vocal alone. When the preview sounds right, switch back to the full song and create your cover.

<details>
<summary><strong>Try a Telugu narration</strong></summary>

Select **Text to speech**, choose **Telugu** and try this line.

> నమస్కారం! నా గొంతుతో నా మొదటి కథను మీకు వినిపిస్తున్నాను.

For Telugu, use a clean 5–10 second Telugu sample and include an exact transcript of the words in your reference recording. Use native script for the new narration.


</details>

<details>
<summary><strong>Find saved audio and troubleshoot a weak voice match</strong></summary>

Open **Library** to play or download finished audio. If the original singer leaks through, try a section without harmonies, reverb or overlapping singers. If the voice sounds distant, record closer to the microphone and keep the level steady.


</details>

## Privacy and responsible use

Audio stays on your computer. The app runs a local service on port `7938` and stores recordings, exports and models on Mac in `~/Library/Application Support/PaperMic` (or the original `Padutha Theyaga` directory on upgrades). Quit after processing to stop the service. Use voices and audio you own or have permission to use. The Hugging Face cache stores speech model files separately.

## Development

On an Apple Silicon Mac with Swift, Python 3.12, Git and uv, run `bash build.sh` in a clean checkout. The bundled release includes CPython, dependencies and an FFmpeg binary from imageio-ffmpeg. The build needs network access to install packages. No audio or model weights are included.

## Credits and use

GPL-3.0 for the application code. [Seed-VC](https://github.com/Plachtaa/seed-vc/tree/51383efd921027683c89e5348211d93ff12ac2a8) modules are included under GPL-3.0 with optional training and plotting imports deferred. Fonts and Lucide icons retain their included licenses. The studio illustration is project branding.

Model terms apply separately. [IndicF5](https://huggingface.co/ai4bharat/IndicF5) requires explicit permission to clone voices. The app also uses [Whisper](https://huggingface.co/openai/whisper-small), [BigVGAN](https://huggingface.co/nvidia/bigvgan_v2_44khz_128band_512x), [CAMPPlus](https://huggingface.co/funasr/campplus), [RMVPE](https://huggingface.co/lj1995/VoiceConversionWebUI), [Seed-VC](https://huggingface.co/Plachta/Seed-VC) and TorchAudio HDemucs. See [FFmpeg](https://ffmpeg.org/download.html) and [imageio-ffmpeg](https://github.com/imageio/imageio-ffmpeg) for multimedia sources and build details.

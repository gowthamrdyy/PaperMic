# Padutha Theyaga • పాడుతా తీయగా

A local voice studio for Apple Silicon Macs running macOS 14 or newer. Record or import your own voice, convert a vocal, mix a song cover or read text in Telugu, Tamil, Malayalam or English.

![Studio artwork](Studio/public/singer.png)

[Download the Mac app](https://github.com/gowthamrdyy/padutha-theyaga/releases/latest/download/Padutha-Theyaga-arm64.dmg) · [Model manifest](Studio/models.json)

## Install

Open the DMG and drag Padutha Theyaga to Applications. The build is ad hoc signed and has no Apple notarization. macOS may block opening it. Verify the release checksum before deciding whether to trust it.

Choose **Download models** in the top bar. Select covers, speech, or both. Allow about 10 GB free for installation and working space. Weights are downloaded on demand from their original publishers, checked against the pinned SHA-256 manifest and shared across modes. Reopen the download panel to resume an interrupted transfer. Keep the app open until installation finishes.

## Use

Record 5–20 seconds alone in a quiet room. Save a voice to reuse it. Use audio you own or have permission to edit and only clone authorized voices. For a long song, choose a 15-second preview first. Pitch changes affect only the vocal. Duets, backing singers and reverb can reduce separation quality. Speech works best with native script and a reference transcript.

The app runs a loopback service on port 7938. Recordings, models and exports live under ~/Library/Application Support/Padutha Theyaga. The app does not send audio to a cloud service. Quit after processing to stop the service.

## Development

On an Apple Silicon Mac with Swift, Python 3.12 and uv, run `bash build.sh` in a clean checkout. The bundled release includes CPython, dependencies and an FFmpeg binary from imageio-ffmpeg. The build needs network access to install packages. No audio or model weights are included.

## Credits and use

GPL-3.0 for the application code. [Seed-VC](https://github.com/Plachtaa/seed-vc/tree/51383efd921027683c89e5348211d93ff12ac2a8) modules are included under GPL-3.0 with optional training and plotting imports deferred. Fonts and Lucide icons retain their included licenses. The portrait illustration is project branding.

Model terms apply separately. [OmniVoice](https://huggingface.co/k2-fsa/OmniVoice) weights are for non-commercial use (CC BY-NC). The app also uses [Whisper](https://huggingface.co/openai/whisper-small), [BigVGAN](https://huggingface.co/nvidia/bigvgan_v2_44khz_128band_512x), [CAMPPlus](https://huggingface.co/funasr/campplus), [RMVPE](https://huggingface.co/lj1995/VoiceConversionWebUI), [Seed-VC](https://huggingface.co/Plachta/Seed-VC) and TorchAudio HDemucs. See [FFmpeg](https://ffmpeg.org/download.html) and [imageio-ffmpeg](https://github.com/imageio/imageio-ffmpeg) for multimedia sources and build details.

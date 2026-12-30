# Windows x64 preview · 1.2.0

This is a source launcher for Windows 10/11 x64 with CPU inference. Windows dependencies were resolved for CPython 3.12. End-to-end testing on a Windows machine is still pending.

1. Install 64-bit Python 3.12 with the Python Launcher from https://www.python.org/downloads/windows/ and enable Windows long paths if offered.
2. Extract the whole ZIP to a short path such as C:\PaperMic. Open Start.cmd. Leave its window open during use.
3. The first run downloads PyTorch CPU and Python packages into %LOCALAPPDATA%\PaperMic. The studio opens in your browser at http://127.0.0.1:7938. If interrupted, run Start.cmd again.
4. Open Download models. Choose speech (1.46 GB), covers (2.83 GB) or both (4.28 GB). To download IndicF5, request access at https://huggingface.co/ai4bharat/IndicF5 and enter a Hugging Face read token authorized for that model in the local models panel. Reserve extra space for Python, downloads and exports.
5. For Telugu, record 5–10 seconds in Telugu and enter the exact reference transcript. Put the new words in Your script.
6. Press Ctrl+C in the console to stop after processing. Voice profiles, models and results remain in %LOCALAPPDATA%\PaperMic.

Existing installations keep their data in %LOCALAPPDATA%\Padutha Theyaga. The preview is unsigned. CPU generation can be slow. Model terms and voice permissions in README.md apply.

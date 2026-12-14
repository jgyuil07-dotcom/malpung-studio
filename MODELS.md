# Local model setup

The repository contains code and a [manifest](models.lock.json) of eight files with exact upstream revisions, file sizes and SHA-256 digests. Weights are downloaded from Hugging Face only when you explicitly run the downloader.

| Function | Source | Upstream terms |
| --- | --- | --- |
| Text detection | [Comic Text Detector ONNX](https://huggingface.co/kuanhusn/mangayaku-onnx-int8) | GPL-3.0 |
| Japanese OCR | [Manga OCR ONNX Q8](https://huggingface.co/kimchireader/manga-ocr-onnx-q8) | Apache-2.0 |
| Translation | [NLLB-200 distilled 600M](https://huggingface.co/facebook/nllb-200-distilled-600M) · [CTranslate2 INT8 conversion](https://huggingface.co/JustFrederik/nllb-200-distilled-600M-ct2-int8) | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) |

Read the upstream terms before downloading or redistributing anything. The translation model is restricted to non-commercial use. The MIT license for the editor does not change model licenses.

- `python fetch_models.py --check` verifies existing files offline.
- `python fetch_models.py --download --skip-mt` installs detection and OCR only. Use the staged recognition tools for local OCR. Do not request local translation in this configuration.
- `python fetch_models.py --download` installs all three models. A valid local file is reused. Each replacement is verified before the file is moved into place. If a download fails, rerun the command. Never disable the hash checks.

모델 없이도 수동 편집이 가능합니다. 기본 번역 모델에는 비상업용 제한이 있으므로 업무용이나 유료 배포를 계획한다면 각 모델의 이용 조건을 별도로 검토하세요.

# Malpung Studio · 말풍 스튜디오

A local-first comic lettering editor for Windows. Detect Japanese text, translate into Korean, repair backgrounds and edit each text layer before export. The interface is in Korean. The source includes a hand-drawn canvas demo and works without an API key for local tasks.

일본어 만화와 이미지의 글자를 인식해 한국어로 바꾸고, 말풍선에 맞춰 식자하는 편집기입니다. 자동 번역 후에도 원문과 번역문, 글꼴·외곽선·행간, 원문을 지운 영역을 직접 조정할 수 있습니다.

## Windows에서 시작하기

Windows x64, Python 3.12 x64와 최신 Chrome을 권장합니다. **Code → Download ZIP**에서 내려받아 압축을 풀고, 이 README가 있는 폴더에서 PowerShell을 여세요.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe start.py
```

이 단계에서 예제와 수동 편집을 사용할 수 있습니다. 실행 창을 열어 둔 채로 작업하세요. 종료하기 전에 Ctrl+S로 프로젝트를 저장합니다.

### 로컬 자동 번역 켜기

[모델별 이용 조건](MODELS.md)을 먼저 확인하세요. 기본 번역 모델은 **비상업용**입니다. 약 880 MB를 처음 한 번 받습니다. 편집기를 닫고 같은 폴더에서 다음 명령을 실행하세요.

```powershell
.\.venv\Scripts\python.exe fetch_models.py --download
.\.venv\Scripts\python.exe fetch_models.py --check
.\.venv\Scripts\python.exe start.py
```

1. 예제에서 **이 페이지 번역**을 누르거나 사용 권한이 있는 JPG, PNG, WebP를 끌어 놓습니다.
2. 누락된 글자는 **영역 번역**으로 직접 지정합니다. 작품별 지침에서 용어를 `艦長=함장`처럼 입력하고 원문 말투나 장르를 선택합니다.
3. 원본과 비교해 확인이 필요한 레이어, 세로 문구, 배경 복원 범위를 조정합니다. 로고나 인쇄된 크레딧은 인식이 부정확할 수 있습니다.
4. **작업 저장**으로 편집 가능한 `.malpung` 파일을 만들고, **내보내기**로 완성 이미지를 저장합니다.

### 데이터와 비용

- 로컬 서버는 `127.0.0.1`의 18758~18768 중 한 포트에서 실행됩니다. 원본 배포본과 포트 및 저장 폴더를 분리했습니다.
- OpenAI API는 선택 사항입니다. 번역·검수는 원문, 설정과 문맥 등을 사용하고, 외부 재인식과 이미지 복원은 선택한 이미지 영역을 보낼 수 있습니다. 승인 화면의 전송 범위를 확인하세요. API 요금은 별도이며 앱의 예산 표시는 추정치입니다.
- 키는 세션 중에만 보관하거나 Windows DPAPI로 보호해 `%LOCALAPPDATA%\MalpungStudioOSS` 아래에 저장할 수 있습니다. 키나 작업 파일을 이 저장소에 올리지 마세요. 작업 파일에는 원본 이미지, 글꼴, 용어집 등이 포함될 수 있습니다.
- 특수한 작품의 로고를 식별하는 개인용 참조 자료는 제공하지 않습니다. 공개본은 일반 감지와 OCR을 사용하므로 개인용 판과 결과가 다를 수 있습니다.
- 글자 감지와 복원은 배경을 오인할 수 있습니다. 원본을 별도로 보관하고 번역문과 지운 영역을 확인하세요.

## Development

Run `python -m unittest discover -s tests -v` from this directory. Install the requirements for the vision tests. Tests use synthetic inputs and a loopback server. They require no model downloads or paid API access.

The [MIT license](LICENSE) covers the project code. Downloaded models, third-party libraries, imported artwork and fonts retain their own terms. See [model notes](MODELS.md), [contribution guide](CONTRIBUTING.md) and [security reporting](SECURITY.md).

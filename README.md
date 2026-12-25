# 8×8 코치

10K 기록과 신체 정보로 하이록스 디비전별 도전 기록을 추천하고, 대회일까지의 훈련 계획을 만드는 웹앱입니다. 운동 캡처를 넣으면 기기 안에서 읽어 강도, 휴식, 다음 훈련을 알려줍니다.

- 서버와 가입이 없습니다. 데이터는 사용자의 브라우저에만 저장됩니다.
- 예측과 훈련 기준은 대부분 이 앱의 가정입니다. 근거는 `predict.js`, `engine.js`, `analysis.js`의 주석에 있습니다.
- HYROX, Apple과 관계없는 독립 프로젝트이며 의료 조언이 아닙니다.

테스트: `node --test`

글자 인식: [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0). 라이선스는 `ocr-lib/tesseract`에 있습니다.

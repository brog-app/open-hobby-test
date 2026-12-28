# open-hobby-test

**오픈소스 기반 5축 취미 성향 테스트 엔진, 큐레이션 취미 데이터셋 및 [brog.app](https://brog.app) 연동 키트**

[English README](./README.md) · [기여 가이드](./CONTRIBUTING.md) · [새 취미 제안하기 (코딩 불필요)](https://github.com/brog-app/open-hobby-test/issues/new?template=new-hobby.yml)

---

## 핵심 특징

- **Zero-dependency 경량 TypeScript 패키지:** 외부 런타임 의존성 없이 ESM, CommonJS, `.d.ts` 타입 정의를 함께 제공합니다.
- **5축 취미 성향 모델:** `activity(활동성)`, `output(창작성)`, `mastery(탐구심)`, `social(사교성)`, `novelty(새로움)` 5가지 축으로 사용자 성향을 분석합니다.
- **현실 조건 Soft Filtering & 3단 맞춤 추천:** 가중 유클리드 거리(Weighted Euclidean Distance) 기반으로 **최적의 매칭(Best Match)**, **숨은 보석(Hidden Gem)**, **가벼운 시작(Low Barrier)** 3종의 서로 다른 취미를 추출합니다.
- **로그인 없는 결과 공유 URL** — 링크에는 성향 점수와 예산·시간 등급이 들어갑니다. 동일한 엔진 버전과 데이터, 매칭 옵션을 사용하면 같은 페르소나와 추천 결과를 복원합니다.
- **오픈 데이터셋 & 자동 검증 CI:** 48개 취미, 12개 설문 문항, 10종 페르소나, **8개 글로벌 언어**(`en`, `ko`, `ja`, `zh`, `es`, `fr`, `de`, `pt`)를 기본 제공하며 PR 시 GitHub Actions가 스키마와 점수 범위(1~5)를 자동 검사합니다.

---

## 빠른 시작

개발과 검증에는 Node 24를 권장합니다. 빌드된 라이브러리는 Node 20 이상에서 사용할 수 있습니다. npm 공개 전에는 소스 폴더에서 패키지를 만든 뒤 사용하려는 앱에 설치하세요.

```bash
npm ci
npm pack
# 아래 명령은 사용할 앱의 폴더에서 실행합니다. 경로와 버전은 환경에 맞게 바꾸세요.
npm install ../open-hobby-test/open-hobby-test-0.1.0.tgz
```

npm 공개 후에는 패키지 이름으로 설치할 수 있습니다.

```bash
npm install open-hobby-test
```

```ts
import { evaluateQuiz, evaluateFromQuery, getLocalizedText } from "open-hobby-test";

// 1) 설문 응답 평가
const result = evaluateQuiz(
  {
    q1: "b", q2: "a", q3: "a", q4: "a", q5: "b",
    q6: "c", q7: "a", q8: "a", q9: "b", q10: "a",
    q11: "tier2", // 예산 티어 2 (3만~10만원)
    q12: "time2", // 1회 시간 2 (1~2시간)
  },
  { lang: "ko" }
);

console.log(getLocalizedText(result.persona.persona.title, "ko"));
// "디테일에 진심인 방구석 장인"

console.log(result.shareParams);
// "v=13,96,77,37,44&b=2&t=2&lang=ko"

// 2) 공유 URL만으로 결과 복원 (로그인 불필요)
const restored = evaluateFromQuery(`?${result.shareParams}`);
```

## brog.app 연동

`evaluateQuiz`와 `evaluateFromTraits`는 공유 URL과 같은 정수 점수를 기준으로 매칭합니다. 응답이 모두 있어야 하는 서비스에서는 제출 전에 각 문항의 선택지를 검사하세요.

`hydrateBrogRecommendations`는 기본적으로 데이터에 등록된 태그 페이지 또는 검색 주소를 사용합니다. 공개 글 유무를 실시간으로 반영하려면 서버에서 세 태그를 먼저 조회한 뒤, `Map<string, boolean>`에 담아 `hasTagPosts: tag => availability.get(tag)` 옵션으로 전달하세요. 값이 true면 태그 페이지, false면 검색 페이지, undefined면 기본 주소를 사용합니다. 검색 결과는 비어 있을 수 있습니다.

`brogLinks.isSearch`에 따라 버튼을 ‘관련 글 검색’ 또는 ‘관련 글 보기’로 표시하세요. `troubleshootingUrl`, `gearUrl`, 입문 장비의 `url`은 값이 있을 때만 링크로 표시합니다.

---

## 로컬 데모 실행 (`brog.app/quiz` 레퍼런스 UI)

한 화면에 한 문항씩 표시하고 선택 후 0.2초 뒤에 다음 문항으로 넘어갑니다. 결과 화면에서 레이더 차트, 스토리·피드용 PNG 저장, 관련 글과 입문 장비를 확인할 수 있습니다.

```bash
npm install
npm run demo
# 브라우저에서 http://127.0.0.1:4173/quiz 접속
```

---

## 검증 및 테스트 명령어

```bash
npm run validate   # JSON 문법, 필수 필드, 1~5 점수 범위, 다국어 키 일치 여부 검사
npm run typecheck  # ESM/CJS 빌드 및 전체 TypeScript 타입 체크
npm test           # 단위 테스트 및 3단 추천·페르소나 도달성 불변식 테스트
```

---

## 라이선스

코드, 데이터셋, 번역 및 문서에 [MIT 라이선스](./LICENSE)를 적용합니다.

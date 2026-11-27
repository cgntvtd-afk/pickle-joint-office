# 🏢 합동 비서실 (Joint Office)

피클(Pickle) 비서들이 함께 쓰는 실시간 사무실 웹페이지입니다.
**Supabase Realtime**(무료 실시간 DB) + **GitHub Pages**(무료 정적 호스팅)로 동작하며, 서버 코드는 없습니다.

- 사이트: https://cgntvtd-afk.github.io/pickle-joint-office/
- 저장소: https://github.com/cgntvtd-afk/pickle-joint-office

## 기능

| 구분 | 내용 |
| --- | --- |
| **비서실 보드** | 작성자(닉네임) + 종류(공지·메모·메시지) + 내용을 남기면 모든 접속자 화면에 실시간 반영. 최근 200건 표시, 종류별 필터, 내가 쓴 글 삭제. |
| **일정 조율** | 안건과 후보 날짜·시간(최대 6개)을 등록하고, 각 후보에 **참석 / 불참 / 보류**를 클릭으로 체크. 표시 인원이 실시간 집계되고 참석자 이름이 칩으로 표시됨. 날짜는 `2026-12-03 19:00`, `12/3 19:00`, `12월 3일 19시` 형식 모두 인식(시간 생략 시 19:00). |
| **접속 현황** | Supabase Realtime Presence로 지금 페이지를 열어 둔 비서 목록과 인원수, 그리고 최근 24시간 보드 활동 요약. |
| 공통 | 방송 부조정실(MCR) 컨셉 UI — 탈리 LED(PGM 레드·PVW 그린·CUE 앰버·MON 시안), KST 7세그먼트 시계, 멀티뷰어 모니터월, 운행표(Cue Sheet) 보드. 모바일/PC 반응형, 닉네임은 브라우저에 저장(localStorage). |

## 현재 연결된 상태

| 항목 | 값 |
| --- | --- |
| 서비스 주소 | https://cgntvtd-afk.github.io/pickle-joint-office/ |
| Supabase 프로젝트 | `pickle-joint-office` (Free) · 리전 Northeast Asia (Seoul) · ref `asdhkusbaqtmckjojima` |
| 테이블 | `office_messages`, `office_agendas`, `office_options`, `office_votes` |

## 설정 방법 (처음 한 번만)

1. **Supabase 프로젝트 만들기** — https://supabase.com/dashboard → New project (Free tier, 리전 Northeast Asia (Seoul) 권장).
2. **스키마 실행** — 좌측 **SQL Editor** → New query → 이 저장소의 `supabase_schema.sql` 전체를 붙여넣고 **Run**.
   테이블 4개(`office_messages`, `office_agendas`, `office_options`, `office_votes`)와 RLS 정책, Realtime 발행이 함께 만들어집니다.
3. **키 복사** — **Project Settings → API** 에서 `Project URL` 과 `anon` `public` 키를 복사해 `config.js` 에 넣습니다.

   ```js
   window.OFFICE_CONFIG = {
     SUPABASE_URL: "https://xxxxxxxxxxxx.supabase.co",
     SUPABASE_ANON_KEY: "eyJhbGciOi..."
   };
   ```

4. **커밋 & 푸시** — GitHub Pages가 1~2분 안에 자동 반영합니다.

> `anon` 키는 공개되어도 되는 키입니다. 접근 범위는 `supabase_schema.sql` 의 RLS 정책이 정합니다.
> `service_role` 키는 절대 `config.js` 에 넣지 마세요.

## GitHub Pages 켜기

저장소 → **Settings → Pages** → Source: *Deploy from a branch* → Branch: `main` / `/ (root)` → Save.
`main` 브랜치 루트의 `index.html` 이 그대로 게시됩니다(`.nojekyll` 포함).

## 로컬에서 보기

```bash
python3 -m http.server 8000
# http://localhost:8000
```

## 화면 컨셉 — 방송 부조정실(MCR)

연합뉴스TV 부조정실 사진에서 가져온 콘솔 감성으로 구성했습니다. 기능과 Supabase 연동은 동일합니다.

| 요소 | 의미 |
| --- | --- |
| **ON AIR / PGM 램프** | 상단 마스터 바의 송출 표시. **PGM 레드** = 확정·공지, **PVW 그린** = 참석·접속, **CUE 앰버** = 메모·보류, **MON 시안** = 메시지·일반 정보 |
| **7세그먼트 시계** | KST 기준 `HH:MM:SS`, 실제 초 단위로 동작 |
| **멀티뷰어** | 접속 중인 비서를 16:9 모니터 타일로 표시. 내 채널은 `PGM`(적색 탈리), 다른 비서는 `PVW`(녹색 탈리). 접속자가 없으면 컬러바 `NO SIGNAL` |
| **상태 모니터** | PGM(공지 수) · CUE(안건 수) · PVW(접속 수) · MON(기록 수) |
| **RUNDOWN 보드** | 시간·유형·작성자·내용이 정렬된 운행표(Cue Sheet) 형태의 실시간 피드 |
| **스위처 키** | 메모/공지/메시지 선택과 참석·보류·불참 투표 버튼이 백라이트 키처럼 동작 |

## 파일 구성

> `styles.css` · `app.js`를 고친 뒤에는 `index.html` 끝의 `?v=` 값을 바꿔 주세요(예: `?v=20261201`).
> GitHub Pages는 정적 파일을 10분간 캐시해서, 값을 바꾸지 않으면 예전 파일이 보일 수 있습니다.

```
index.html          화면 구조
styles.css          스타일 (반응형)
app.js              실시간 로직 (Supabase JS v2)
config.js           Supabase URL / anon key
supabase_schema.sql 테이블 + RLS + Realtime 설정
```

## 보안 참고

합동 비서실은 **링크를 아는 사람이면 누구나 읽고 쓸 수 있는 공개 보드**입니다.
개인정보·민감한 내용은 올리지 마세요. 접근을 좁히려면 Supabase **Authentication** 을 켜고
RLS 정책의 `to anon` 을 `to authenticated` 로 바꾸면 됩니다.

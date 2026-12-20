# 오늘의 머니노트

국장 · 미장 · 코인을 한 화면에서 보는 모바일 우선 데일리 마켓 브리핑 PWA입니다. 거래대금 TOP, 돈의 흐름, 섹터별 대장주 1·2·3, 장 마감 셋업 스캐너를 함께 제공합니다.

## 실행

```bash
npm install
npm run icons
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000) 을 엽니다.

## 데이터

공개 시세와 뉴스만 사용하며 API 키는 필요하지 않습니다.

- 국장: 네이버 금융 테마·업종, Yahoo Finance, Google 뉴스
- 미장: Yahoo Finance 섹터 구성 종목, Google 뉴스
- 코인: 업비트, 바이낸스 공개 시세(차단 시 CoinGecko), Alternative.me 공포탐욕지수

서버는 응답을 메모리에 잠시 캐시하고, 원 출처가 실패하면 직전 정상 데이터를 보여 줍니다.

셋업 스캐너는 `/api/scanner?market=us|kr|crypto`에서 최근 일봉으로 셋업·진입가·목표가·손절가를 계산합니다.

## 고지

투자 권유가 아니며 공개 시세·뉴스를 요약 제공합니다.

// A fixed sample of how Galpi answers, shown to visitors before they sign up. Books and evidence come
// from the reviewed corpus (BookAppAI/evaluation/reviewed/seed.json); evidence must stay a verbatim quote.
// availableNow is illustrative, not a real library's state; picks must come from available books.
export type GalpiExamplePick = {
  isbn: string;
  title: string;
  authors: string;
  reason: string;
  evidence: string;
};

export const GALPI_EXAMPLE = {
  situation: '퇴근길 30분, 가볍게 읽고 싶어',
  list: [
    { isbn: '9788936434120', title: '소년이 온다', availableNow: false },
    { isbn: '9788956609959', title: '종의 기원', availableNow: true },
    { isbn: '9791165341909', title: '달러구트 꿈 백화점', availableNow: true },
    { isbn: '9788932039114', title: '브로콜리 펀치', availableNow: true },
    { isbn: '9791130690940', title: '레슨 인 케미스트리', availableNow: false },
  ],
  picks: [
    {
      isbn: '9788932039114',
      title: '브로콜리 펀치',
      authors: '이유리',
      reason: '단편 소설집이라 30분에 한 편씩 끊어 읽기 좋고, 기묘한 설정이 가볍게 시작돼요.',
      evidence: '이유리의 소설집은 기묘한 사건을 일상 한가운데 두고 사람이 서로를 대하는 방식을 살핀다.',
    },
    {
      isbn: '9791165341909',
      title: '달러구트 꿈 백화점',
      authors: '이미예',
      reason: '꿈을 파는 상점의 하루를 따라가는 판타지라 지친 퇴근길에 부담 없이 빠져들어요.',
      evidence: '이미예는 백화점의 하루를 따라가며 잊은 사람을 다시 만나는 일과 다음 날을 맞는 마음을 연결한다.',
    },
  ] satisfies GalpiExamplePick[],
};

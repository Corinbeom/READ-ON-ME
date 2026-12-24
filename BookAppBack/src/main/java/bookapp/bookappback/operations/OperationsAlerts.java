package bookapp.bookappback.operations;

import bookapp.bookappback.operations.OperationsInsights.Cohort;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;

import java.text.NumberFormat;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/** Alert rules for the operations dashboard and the operator's daily push: one place, so both say the same thing. */
final class OperationsAlerts {
    // Thresholds from founder/marketing.md §6 and the operating limits of the free stack.
    static final double ACTIVATION_RATE = 0.4;
    static final double RETURN_RATE = 0.2;
    static final int MIN_COHORT_SIGNUPS = 5;
    static final double ERROR_RATE_WARNING = 0.05;
    static final double ERROR_RATE_CRITICAL = 0.15;
    static final int MIN_JOBS_FOR_RATE = 10;
    static final long P95_WARNING_MS = 20_000;
    static final double NARU_WARNING = 0.8;
    static final double NARU_CRITICAL = 0.95;
    static final int FEEDBACK_WAIT_DAYS = 2;
    // The scheduler retries every 3 hours, so a ranking still behind after a day has failed about 8 times.
    static final int RANKING_GRACE_HOURS = 24;
    // Checks run every 3 hours, so one busy moment at the provider raises nothing.
    static final int MODEL_FAILURES = 2;
    private static final DateTimeFormatter SINCE = DateTimeFormatter.ofPattern("M/d H:mm");

    private OperationsAlerts() {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Alert(String key, String level, String title, String detail) {
        boolean critical() {
            return "critical".equals(level);
        }
    }

    /** Last 24 hours of Galpi jobs, today's Naru usage (null when Redis could not be read), waiting feedback, the newest complete cohort, the age groups whose popular ranking missed its weekly refresh and the running failure of the first-choice ranking model (null when it answers). */
    record Signals(long completedJobs, long errors, Long p95Ms, Long naruCalls, long naruLimit,
                   long newFeedback, OffsetDateTime oldestNewFeedbackAt, Cohort latestCompleteCohort,
                   List<Integer> staleRankings, RankingModelCheck.Failure rankingModel) {}

    static List<Alert> evaluate(Signals s, ZonedDateTime now) {
        List<Alert> alerts = new ArrayList<>();
        if (s.completedJobs() >= MIN_JOBS_FOR_RATE) {
            double errors = (double) s.errors() / s.completedJobs();
            if (errors >= ERROR_RATE_WARNING) {
                alerts.add(new Alert("galpi-errors", errors >= ERROR_RATE_CRITICAL ? "critical" : "warning",
                        "갈피 오류율 " + percent(s.errors(), s.completedJobs()),
                        "최근 24시간 완료 " + s.completedJobs() + "건 중 오류 " + s.errors() + "건"));
            }
        }
        if (s.p95Ms() != null && s.p95Ms() >= P95_WARNING_MS) {
            alerts.add(new Alert("galpi-latency", "warning", String.format(Locale.ROOT, "갈피 응답 P95 %.1f초", s.p95Ms() / 1000.0),
                    "기준 " + P95_WARNING_MS / 1000 + "초를 넘었어요"));
        }
        if (s.naruCalls() == null) {
            alerts.add(new Alert("naru-unknown", "warning", "도서관 API 사용량을 읽지 못했어요", "Redis 연결을 확인해주세요"));
        } else if (s.naruLimit() > 0) {
            double used = (double) s.naruCalls() / s.naruLimit();
            if (used >= NARU_WARNING) {
                NumberFormat number = NumberFormat.getIntegerInstance(Locale.KOREA);
                alerts.add(new Alert("naru-quota", used >= NARU_CRITICAL ? "critical" : "warning",
                        "도서관 API 오늘 " + percent(s.naruCalls(), s.naruLimit()) + " 사용",
                        number.format(s.naruCalls()) + " / " + number.format(s.naruLimit()) + "회 · 다 쓰면 소장·대출 표시가 멈춰요"));
            }
        }
        if (s.newFeedback() > 0 && s.oldestNewFeedbackAt() != null) {
            long days = Duration.between(s.oldestNewFeedbackAt().toInstant(), now.toInstant()).toDays();
            if (days >= FEEDBACK_WAIT_DAYS) {
                alerts.add(new Alert("feedback-wait", "warning", "확인 안 한 의견 " + s.newFeedback() + "건",
                        "가장 오래된 의견이 " + days + "일째 기다리고 있어요"));
            }
        }
        if (!s.staleRankings().isEmpty()) {
            String groups = String.join("·", s.staleRankings().stream().map(age -> age == 0 ? "전체" : age + "대").toList());
            alerts.add(new Alert("popular-ranking", "warning", "인기 도서 순위 " + s.staleRankings().size() + "개가 갱신되지 않았어요",
                    groups + " · 갱신일이 하루 넘게 지났고 3시간마다 다시 시도하고 있어요"));
        }
        RankingModelCheck.Failure model = s.rankingModel();
        if (model != null && (model.rejected() || model.count() >= MODEL_FAILURES)) {
            alerts.add(new Alert("ranking-model", "warning", "갈피 1순위 추천 모델(Sonnet)이 멈췄어요",
                    modelProblem(model.reason()) + " · " + SINCE.format(model.since().atZone(OperationsInsights.SEOUL))
                            + "부터 · 예비 모델이 대신 추천해요"));
        }
        Cohort cohort = s.latestCompleteCohort();
        if (cohort != null && cohort.signups() >= MIN_COHORT_SIGNUPS) {
            String week = weekLabel(cohort.weekStart()) + " 가입 " + cohort.signups() + "명";
            if ((double) cohort.activated() / cohort.signups() < ACTIVATION_RATE) {
                alerts.add(new Alert("activation", "warning", "활성화율 " + percent(cohort.activated(), cohort.signups()),
                        week + " · 기준 " + Math.round(ACTIVATION_RATE * 100) + "% 미만이면 첫 화면·붙여넣기 흐름부터"));
            }
            if ((double) cohort.returned() / cohort.signups() < RETURN_RATE) {
                alerts.add(new Alert("return", "warning", "7일 재방문율 " + percent(cohort.returned(), cohort.signups()),
                        week + " · 다시 열 이유(대출 알림 등)를 앞당길 때"));
            }
        }
        alerts.sort(Comparator.comparing((Alert alert) -> !alert.critical()));
        return alerts;
    }

    private static String modelProblem(String reason) {
        return switch (reason) {
            case "NOT_CONFIGURED" -> "AI 서버에 API 키가 없어요";
            case "HTTP_401", "HTTP_403" -> "API 키가 만료됐거나 막혔어요 (" + reason.replace('_', ' ') + ")";
            case "HTTP_400", "HTTP_402" -> "요청이 거절됐어요. 크레딧 잔액부터 확인해주세요 (" + reason.replace('_', ' ') + ")";
            case "HTTP_429" -> "사용 한도에 걸렸어요 (HTTP 429)";
            case "TIMEOUT", "REQUEST_ERROR" -> "응답이 없거나 연결되지 않아요";
            default -> "모델이 오류로 답해요 (" + reason.replace('_', ' ') + ")";
        };
    }

    static Cohort latestComplete(List<Cohort> cohorts) {
        for (int i = cohorts.size() - 1; i >= 0; i--) if (cohorts.get(i).complete()) return cohorts.get(i);
        return null;
    }

    /** Push text: the count in the title, the first two problems in the body. */
    static String[] pushMessage(List<Alert> alerts) {
        long critical = alerts.stream().filter(Alert::critical).count();
        String title = "Read On Me 운영 · 확인할 것 " + alerts.size() + "건" + (critical > 0 ? " (위험 " + critical + ")" : "");
        String body = String.join(" · ", alerts.stream().limit(2).map(Alert::title).toList())
                + (alerts.size() > 2 ? " 외 " + (alerts.size() - 2) + "건" : "");
        return new String[] {title, body};
    }

    private static String percent(long part, long whole) {
        return Math.round(100.0 * part / whole) + "%";
    }

    private static String weekLabel(String weekStart) {
        LocalDate day = LocalDate.parse(weekStart);
        return day.getMonthValue() + "/" + day.getDayOfMonth() + " 주";
    }
}

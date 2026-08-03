-- AlterTable
ALTER TABLE "Client" ADD COLUMN "birthdayWeekReminderSentAt" TIMESTAMP(3),
ADD COLUMN "birthdayDayReminderSentAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Client_birthMonth_birthDay_idx" ON "Client"("birthMonth", "birthDay");

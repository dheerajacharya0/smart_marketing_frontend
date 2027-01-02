import { OnboardingFrame, OptionListSkeleton, StepCard, StepHeaderSkeleton } from "@/components/onboarding/onboarding-ui"

export default function Loading() {
  return (
    <OnboardingFrame>
      <StepHeaderSkeleton />
      <StepCard>
        <OptionListSkeleton label="Loading…" />
      </StepCard>
    </OnboardingFrame>
  )
}

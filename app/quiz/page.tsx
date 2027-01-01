import type { Metadata } from 'next';
import { QuizScreen } from '@/components/quiz/QuizScreen';

export const metadata: Metadata = {
  title: 'Higher or Lower',
  description:
    'Test your intuition on tech company prestige. Guess which company has higher community Aura, build a streak, and share your score.',
  openGraph: {
    title: 'Higher or Lower — Tech Prestige Quiz | TierBoard',
    description:
      'Guess which tech company has higher community Aura. Progressive difficulty, Same-Sector Hard Mode, and shareable results.',
  },
};

export default function QuizPage() {
  return <QuizScreen />;
}

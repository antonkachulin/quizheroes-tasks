import Image from "next/image";

export const QUIZHEROES_LOGO_SRC = "/quizheroes-logo.png";

type QuizHeroesLogoProps = {
  className?: string;
  priority?: boolean;
};

export function QuizHeroesLogo({
  className = "h-10 w-auto",
  priority = false,
}: QuizHeroesLogoProps) {
  return (
    <Image
      src={QUIZHEROES_LOGO_SRC}
      alt="QuizHeroes"
      width={512}
      height={160}
      className={className}
      priority={priority}
    />
  );
}

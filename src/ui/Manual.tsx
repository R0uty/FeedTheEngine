import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BUILDINGS } from '../data/buildings';
import { isBuildingOffered, isBuildingOpen, rulesOf, type Progress } from '../data/progression';
import { ITEMS } from '../data/resources';
import { BUILD_KEYS, BUILDABLE_TYPES, type BuildableType } from '../shared/building';
import type { ItemId } from '../shared/items';
import type { RuleSet } from '../shared/journey';
import { Button } from './Button';
import {
  buildingsIn,
  DEMOLISH,
  demolishText,
  factsOf,
  howToUse,
  improvementsOf,
  landingSections,
  leavingSections,
  loopSections,
  recipesFor,
  recordRows,
  researchText,
  stageRows,
  technologyCost,
  technologyRows,
  TITLES,
  type ManualPage,
  type Section,
} from './manualText';
import { Sprite, type PictureOf } from './Sprite';

const RESEARCH = 'Research and records';

const CATEGORIES = ['logistics', 'production', 'power'] as const;

/** These scroll the page that is open, instead of moving the camera. */
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'];

/** Why a building cannot be built yet, or `null` if it is open. */
function closedText(type: BuildableType, progress: Progress | undefined): string | null {
  if (!progress || isBuildingOpen(type, progress)) return null;
  return isBuildingOffered(type, progress) ? 'Not open yet' : 'Not on this planet';
}

/** Explains the game: an index on the left, and the page chosen there on the right. */
export function Manual({
  className,
  pictureOf,
  progress,
  isBall,
  closeLabel,
  onClose,
}: {
  /** Where it is and how large. */
  className: string;
  pictureOf: PictureOf;
  /** Only in a game. The menu has none, so nothing there is open or closed. */
  progress?: Progress;
  /** Whether the planet has a belt, as that of every new game. */
  isBall: boolean;
  closeLabel: string;
  onClose: () => void;
}) {
  // The menu has no game to ask, and tells of what a new one will be.
  const rules = progress ? rulesOf(progress) : 'journey';
  const [page, setPage] = useState<ManualPage>('loop');
  const article = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    article.current?.focus();
    // Before the keys of the game, or Esc would put the tool away as well.
    const onKeyDown = (event: KeyboardEvent) => {
      const inside = article.current?.parentElement?.contains(document.activeElement) ?? false;
      if (event.code === 'Escape') close.current();
      else if (!inside || !SCROLL_KEYS.includes(event.code)) return;
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);
  useEffect(() => {
    article.current?.scrollTo(0, 0);
  }, [page]);

  const entry = (target: ManualPage, name: string, key?: string, closed?: string | null) => (
    <li key={target}>
      <Button
        look="line"
        className={`flex w-full gap-2 border-transparent text-left aria-[current=page]:border-bronze aria-[current=page]:bg-bronze/60 ${closed ? 'text-bone/50 aria-[current=page]:text-bone' : ''}`}
        aria-current={page === target ? 'page' : undefined}
        title={closed ?? undefined}
        onClick={() => setPage(target)}
      >
        {name}
        {key && <kbd className="ml-auto text-bone/70">{key}</kbd>}
      </Button>
    </li>
  );

  return (
    <section aria-label="Manual" className={`panel flex flex-col ${className}`} data-hud>
      <div className="flex items-center border-b border-bronze/50 px-2 pb-1.5">
        <h2 className="mr-auto font-title text-[1.2em] tracking-wide">Manual</h2>
        <Button title="Esc" onClick={onClose}>
          {closeLabel}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label="Contents"
          className="w-46 shrink-0 overflow-y-auto border-r border-bronze/50 py-2 pr-2 [scrollbar-color:var(--color-bronze)_transparent]"
        >
          <ul>
            {entry('loop', 'How it works')}
            {entry('stages', 'Stages of the Engine')}
            {entry('research', RESEARCH)}
            {rules === 'journey' && entry('landing', TITLES.landing)}
            {rules === 'journey' && entry('leaving', TITLES.leaving)}
          </ul>
          {CATEGORIES.map((category) => (
            <section key={category}>
              <h3 className="mt-2 px-2 text-bone/70 capitalize">{category}</h3>
              <ul>
                {buildingsIn(rules)
                  .filter((type) => BUILDINGS[type].category === category)
                  .map((type) =>
                    entry(
                      type,
                      BUILDINGS[type].name,
                      BUILD_KEYS[BUILDABLE_TYPES.indexOf(type)],
                      closedText(type, progress),
                    ),
                  )}
              </ul>
            </section>
          ))}
          <ul className="mt-2 border-t border-bronze/30 pt-2">
            {entry('demolish', DEMOLISH.name, DEMOLISH.key)}
          </ul>
        </nav>
        <article
          ref={article}
          tabIndex={0}
          aria-label="Page"
          className="min-w-0 flex-1 overflow-y-auto px-4 py-2 leading-relaxed [scrollbar-color:var(--color-bronze)_transparent] focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-bronze"
        >
          {page === 'loop' && <LoopPage rules={rules} isBall={isBall} />}
          {page === 'landing' && <LandingPage />}
          {page === 'leaving' && <LeavingPage isBall={isBall} />}
          {page === 'research' && <ResearchPage rules={rules} />}
          {page === 'stages' && (
            <StagesPage
              rules={rules}
              open={(target) => {
                setPage(target);
                // The button goes away with its page and must not take the focus with it.
                article.current?.focus();
              }}
            />
          )}
          {page === 'demolish' && <DemolishPage rules={rules} />}
          {page !== 'loop' &&
            page !== 'stages' &&
            page !== 'research' &&
            page !== 'landing' &&
            page !== 'leaving' &&
            page !== 'demolish' && (
              <BuildingPage type={page} rules={rules} pictureOf={pictureOf} progress={progress} />
            )}
        </article>
      </div>
    </section>
  );
}

const Title = ({ children }: { children: ReactNode }) => (
  <h3 className="font-title text-[1.5em]">{children}</h3>
);

const Heading = ({ children }: { children: ReactNode }) => (
  <h4 className="mt-4 mb-1 border-b border-bronze/30 font-title text-[1.1em]">{children}</h4>
);

const Paragraphs = ({ text }: { text: readonly string[] }) =>
  text.map((paragraph) => (
    <p key={paragraph} className="mt-1.5">
      {paragraph}
    </p>
  ));

const Sections = ({ sections }: { sections: readonly Section[] }) =>
  sections.map(({ title, text }) => (
    <section key={title}>
      <Heading>{title}</Heading>
      <Paragraphs text={text} />
    </section>
  ));

function LoopPage({ rules, isBall }: { rules: RuleSet; isBall: boolean }) {
  return (
    <>
      <Title>How it works</Title>
      <p className="mt-1 text-bone/70">
        Extract, transport, process, feed the Engine. What it opens makes the next round larger.
      </p>
      <Sections sections={loopSections(rules, isBall)} />
    </>
  );
}

function LandingPage() {
  return (
    <>
      <Title>{TITLES.landing}</Title>
      <p className="mt-1 text-bone/70">
        You choose where the Engine lands. This is how, and what makes one place better than
        another.
      </p>
      <Sections sections={landingSections()} />
    </>
  );
}

function LeavingPage({ isBall }: { isBall: boolean }) {
  return (
    <>
      <Title>{TITLES.leaving}</Title>
      <p className="mt-1 text-bone/70">
        A planet is used up and left for good. This is how, and what it costs and brings.
      </p>
      <Sections sections={leavingSections(isBall)} />
    </>
  );
}

function StagesPage({ rules, open }: { rules: RuleSet; open: (page: ManualPage) => void }) {
  return (
    <>
      <Title>Stages of the Engine</Title>
      <p className="mt-1 text-bone/70">
        What each stage asks for, and what the Engine gives when it is complete.
      </p>
      <ol className="mt-2">
        {stageRows(rules).map(({ name, demand, buildings, recipes }, i) => (
          <li key={name} className="border-t border-bronze/30 py-1.5">
            <p>
              <strong>
                {i + 1}. {name}
              </strong>
            </p>
            <p className="tabular-nums">Asks for {demand}</p>
            {(buildings.length > 0 || recipes.length > 0) && (
              <p className="mt-0.5 flex flex-wrap items-center gap-1 text-bone/70">
                Opens
                {buildings.map((type) => (
                  <Button key={type} className="text-bone" onClick={() => open(type)}>
                    {BUILDINGS[type].name}
                  </Button>
                ))}
                {recipes.length > 0 && (
                  <span>{`${buildings.length > 0 ? 'and ' : ''}the recipe ${recipes.join(', ')}`}</span>
                )}
              </p>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function ResearchPage({ rules }: { rules: RuleSet }) {
  return (
    <>
      <Title>{RESEARCH}</Title>
      <Paragraphs text={researchText()} />
      <Heading>Records, at normal speed</Heading>
      <ul>
        {recordRows(rules).map(({ item, count, inputs, machine, perMinute, opens }) => (
          <li key={item} className="border-t border-bronze/30 py-1.5 first:border-t-0">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              {inputs.map(([input, needed]) => (
                <Item key={input} item={input} count={needed} />
              ))}
              <span aria-label="becomes">→</span>
              <Item item={item} count={count} />
              <span className="ml-auto text-bone/70">{perMinute} a minute</span>
            </p>
            <p className="text-bone/70">
              {machine} · {opens}
            </p>
          </li>
        ))}
      </ul>
      <Heading>Technologies</Heading>
      <ul>
        {technologyRows(rules).map((technology) => (
          <li key={technology.name} className="mt-1.5">
            <strong>{technology.name}</strong>: {technology.description}{' '}
            <span className="text-bone/70">{technologyCost(technology)}.</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function DemolishPage({ rules }: { rules: RuleSet }) {
  return (
    <>
      <Title>{DEMOLISH.name}</Title>
      <p className="mt-1 text-bone/70">{DEMOLISH.description}</p>
      <Facts facts={[{ label: 'Key', text: DEMOLISH.key }]} />
      <Heading>How to use it</Heading>
      <Paragraphs text={demolishText(rules)} />
    </>
  );
}

const Facts = ({ facts }: { facts: readonly { label: string; text: string }[] }) => (
  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 tabular-nums">
    {facts.map(({ label, text }) => (
      <div key={label} className="contents">
        <dt className="text-bone/70">{label}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
);

function BuildingPage({
  type,
  rules,
  pictureOf,
  progress,
}: {
  type: BuildableType;
  rules: RuleSet;
  pictureOf: PictureOf;
  progress: Progress | undefined;
}) {
  const { name, description } = BUILDINGS[type];
  const closed = closedText(type, progress);
  const recipes = recipesFor(type, rules);
  const improvements = improvementsOf(type, rules);
  return (
    <>
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <Title>{name}</Title>
          <p className="mt-1 text-bone/70">{description}</p>
          {closed && <p className="mt-1">✕ {closed}</p>}
          <Facts facts={factsOf(type, rules)} />
        </div>
        <Sprite name={pictureOf(type)} size={9} />
      </div>
      <Heading>How to use it</Heading>
      <Paragraphs text={howToUse(type, rules)} />
      {recipes.length > 0 && (
        <>
          <Heading>What it makes, at normal speed</Heading>
          <ul>
            {recipes.map(({ id, inputs, from, output, perMinute, power, opens }) => (
              <li key={id} className="border-t border-bronze/30 py-1.5 first:border-t-0">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  {from}
                  {inputs.map(([item, count]) => (
                    <Item key={item} item={item} count={count} />
                  ))}
                  <span aria-label="becomes">→</span>
                  <Item {...output} />
                  <span className="ml-auto text-bone/70">{perMinute} a minute</span>
                </p>
                {(power || opens) && (
                  <p className="text-bone/70">{[power, opens].filter(Boolean).join(' · ')}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {improvements.length > 0 && (
        <>
          <Heading>Technologies that change it</Heading>
          <ul>
            {improvements.map((technology) => (
              <li key={technology.name} className="mt-1.5">
                <strong>{technology.name}</strong>: {technology.description}{' '}
                <span className="text-bone/70">{technologyCost(technology)}.</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

const Item = ({ item, count }: { item: ItemId; count: number }) => (
  <span className="inline-flex items-center gap-1">
    <Sprite name={`item-${item}`} size={1.5} />
    {count} {ITEMS[item].name}
  </span>
);

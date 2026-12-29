import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BUILDINGS } from '../data/buildings';
import { isBuildingOpen, type Progress } from '../data/progression';
import { ITEMS } from '../data/resources';
import { BUILD_KEYS, BUILDABLE_TYPES, type BuildableType } from '../shared/building';
import type { ItemId } from '../shared/items';
import { Button } from './Button';
import {
  DEMOLISH,
  factsOf,
  HOW_TO_USE,
  improvementsOf,
  loopSections,
  recipesFor,
  stageRows,
  type ManualPage,
} from './manualText';
import { Sprite, type PictureOf } from './Sprite';

const CATEGORIES = ['logistics', 'production', 'power'] as const;

/** These scroll the page that is open, instead of moving the camera. */
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/** Explains the game: an index on the left, and the page chosen there on the right. */
export function Manual({
  className,
  pictureOf,
  progress,
  closeLabel,
  onClose,
}: {
  /** Where it is and how large. */
  className: string;
  pictureOf: PictureOf;
  /** Only in a game. The menu has none, so nothing there is open or closed. */
  progress?: Progress;
  closeLabel: string;
  onClose: () => void;
}) {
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

  const entry = (target: ManualPage, name: string, key?: string, locked = false) => (
    <li key={target}>
      <Button
        className={`flex w-full gap-2 border-transparent text-left aria-[current=page]:border-bronze aria-[current=page]:bg-bronze/60 ${locked ? 'text-bone/50 aria-[current=page]:text-bone' : ''}`}
        aria-current={page === target ? 'page' : undefined}
        title={locked ? 'Not open yet' : undefined}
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
        <h2 className="mr-auto font-semibold tracking-widest uppercase">Manual</h2>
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
          </ul>
          {CATEGORIES.map((category) => (
            <section key={category}>
              <h3 className="mt-2 px-2 text-bone/70 capitalize">{category}</h3>
              <ul>
                {BUILDABLE_TYPES.map((type, i) =>
                  BUILDINGS[type].category === category
                    ? entry(
                        type,
                        BUILDINGS[type].name,
                        BUILD_KEYS[i],
                        progress && !isBuildingOpen(type, progress),
                      )
                    : null,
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
          {page === 'loop' && <LoopPage />}
          {page === 'stages' && (
            <StagesPage
              open={(target) => {
                setPage(target);
                // The button goes away with its page and must not take the focus with it.
                article.current?.focus();
              }}
            />
          )}
          {page === 'demolish' && <DemolishPage />}
          {page !== 'loop' && page !== 'stages' && page !== 'demolish' && (
            <BuildingPage type={page} pictureOf={pictureOf} progress={progress} />
          )}
        </article>
      </div>
    </section>
  );
}

const Title = ({ children }: { children: ReactNode }) => (
  <h3 className="text-[1.35em] font-semibold">{children}</h3>
);

const Heading = ({ children }: { children: ReactNode }) => (
  <h4 className="mt-4 mb-1 border-b border-bronze/30 font-semibold">{children}</h4>
);

const Paragraphs = ({ text }: { text: readonly string[] }) =>
  text.map((paragraph) => (
    <p key={paragraph} className="mt-1.5">
      {paragraph}
    </p>
  ));

function LoopPage() {
  return (
    <>
      <Title>How it works</Title>
      <p className="mt-1 text-bone/70">
        Extract, transport, process, feed the Engine. What it opens makes the next round larger.
      </p>
      {loopSections().map(({ title, text }) => (
        <section key={title}>
          <Heading>{title}</Heading>
          <Paragraphs text={text} />
        </section>
      ))}
    </>
  );
}

function StagesPage({ open }: { open: (page: ManualPage) => void }) {
  return (
    <>
      <Title>Stages of the Engine</Title>
      <p className="mt-1 text-bone/70">
        What each stage asks for, and what the Engine gives when it is complete.
      </p>
      <ol className="mt-2">
        {stageRows().map(({ name, demand, buildings, recipes, insight }, i) => (
          <li key={name} className="border-t border-bronze/30 py-1.5">
            <p className="flex gap-4">
              <strong className="mr-auto">
                {i + 1}. {name}
              </strong>
              <span className="tabular-nums">{insight} Insight</span>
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

function DemolishPage() {
  return (
    <>
      <Title>{DEMOLISH.name}</Title>
      <p className="mt-1 text-bone/70">{DEMOLISH.description}</p>
      <Facts facts={[{ label: 'Key', text: DEMOLISH.key }]} />
      <Heading>How to use it</Heading>
      <Paragraphs text={DEMOLISH.howToUse} />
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
  pictureOf,
  progress,
}: {
  type: BuildableType;
  pictureOf: PictureOf;
  progress: Progress | undefined;
}) {
  const { name, description } = BUILDINGS[type];
  const recipes = recipesFor(type);
  const improvements = improvementsOf(type);
  return (
    <>
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <Title>{name}</Title>
          <p className="mt-1 text-bone/70">{description}</p>
          {progress && !isBuildingOpen(type, progress) && <p className="mt-1">✕ Not open yet</p>}
          <Facts facts={factsOf(type)} />
        </div>
        <Sprite name={pictureOf(type)} size={9} />
      </div>
      <Heading>How to use it</Heading>
      <Paragraphs text={HOW_TO_USE[type]} />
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
                <strong>{technology.name}</strong>, {technology.insight} Insight.{' '}
                {technology.description}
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

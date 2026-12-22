"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight } from "lucide-react";
import s from "./about.module.css";

const PILLARS = [
  {
    title: "破芜存真，双向无损",
    desc: "直接解析 .docx、.pdf 与纯文本合同为稳定条款树，在拟真 A4 画布上完成红删绿增修订，导出洁净定稿与可打印审查报告。",
  },
  {
    title: "静默路由，口径归位",
    desc: "前台隐去繁琐的技术配置。后台 Intent Router 自动匹配本地 FTS5 知识库与企业红/黄/绿 Playbook，让合规尺度无声生效。",
  },
  {
    title: "双校验，硬门禁",
    desc: "每条 AI 修订均经结构校验与原文溯源定位；高风险条款未处置清零前，服务端强制拦截定稿，替你守住最后一道防线。",
  },
];

const PRINCIPLES = [
  {
    index: "01",
    tag: "Local-First",
    title: "星火归仓，数据自主",
    body: "企业合同与审查口径是不可外流的核心资产。EchoAI 将工作区数据与检索索引沉淀在本地 SQLite 中，即便断网或无外部模型密钥，核心流程依然完整可验。",
  },
  {
    index: "02",
    tag: "Citation Grounded",
    title: "微光有源，句句落锚",
    body: "法务世界容不下凭空臆测。每一条风险警示与修订建议都必须精确锚定条款原文与对应 Playbook 规则，同时严格守护非目标金额、主体与条款号不被误改。",
  },
  {
    index: "03",
    tag: "Human in the Loop",
    title: "险境清零，由人掌舵",
    body: "AI 负责把隐匿在暗处的星屑隐患悉数摊开，最终采纳或附理由忽略始终交由法务亲手裁决。高风险未清零绝不允许定稿，让效率与审慎不再彼此消耗。",
  },
  {
    index: "04",
    tag: "Audit Decoupled",
    title: "落笔留痕，版本澄明",
    body: "唯有实质正文改动才推进合同版本号；导出、复审、规则热更新与风险处置独立沉入审计日志，随时可回溯每一次落笔的来龙去脉。",
  },
  {
    index: "05",
    tag: "Quiet Craft",
    title: "繁复入幕，纸面留白",
    body: "法务工作台不该像喧闹的工程师控制台。我们把分块索引、意图路由与条款级并发合并藏进幕后，把克制的纸面与专注的审改留给你。",
  },
];

const NAV_ITEMS = [
  { id: "why", label: "缘起" },
  { id: "build", label: "秩序" },
  { id: "mission", label: "愿景" },
  { id: "principles", label: "准则" },
  { id: "story", label: "故事" },
];

type NavTone = "hero" | "light" | "dark";

export function AboutExperience({ loginHref }: { loginHref: string }) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const missionRef = useRef<HTMLElement | null>(null);
  const principlesOuterRef = useRef<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const storyRef = useRef<HTMLElement | null>(null);
  const futureRef = useRef<HTMLElement | null>(null);

  const [navTone, setNavTone] = useState<NavTone>("hero");
  const [cardProgress, setCardProgress] = useState(0);
  const [maxShift, setMaxShift] = useState(0);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    const measure = () => {
      if (viewportRef.current && trackRef.current) {
        const overflow = trackRef.current.scrollWidth - viewportRef.current.clientWidth;
        setMaxShift(Math.max(0, overflow));
      }
    };

    const update = () => {
      const scrollTop = scroller.scrollTop;
      const viewH = scroller.clientHeight;
      const story = storyRef.current;
      if (story) {
        const entry = (scrollTop + viewH - story.offsetTop) / viewH;
        story.style.setProperty("--entry", String(Math.max(0, Math.min(1, entry))));
      }
      const probeY = scrollTop + 56;

      // 1. Determine navbar surface tone based on which band sits under the fixed header
      const inBand = (el: HTMLElement | null) => {
        if (!el) return false;
        const top = el.offsetTop;
        return probeY >= top && probeY < top + el.offsetHeight;
      };

      if (scrollTop < 48) {
        setNavTone("hero");
      } else if (inBand(heroRef.current) || inBand(missionRef.current) || inBand(futureRef.current)) {
        setNavTone("dark");
      } else {
        setNavTone("light");
      }

      // 2. Scrub horizontal principle cards during sticky scroll track
      const outer = principlesOuterRef.current;
      if (outer && window.innerWidth > 900) {
        const start = outer.offsetTop;
        const travel = Math.max(1, outer.offsetHeight - viewH);
        const raw = (scrollTop - start) / travel;
        setCardProgress(Math.min(1, Math.max(0, raw)));
      }
    };

    const scrollKey = "echoai:about:scrollTop";
    const savePosition = () => sessionStorage.setItem(scrollKey, String(scroller.scrollTop));

    measure();
    update();

    scroller.addEventListener("scroll", update, { passive: true });
    window.addEventListener("pagehide", savePosition);
    window.addEventListener("resize", measure);
    window.addEventListener("resize", update);
    return () => {
      scroller.removeEventListener("scroll", update);
      window.removeEventListener("pagehide", savePosition);
      window.removeEventListener("resize", measure);
      window.removeEventListener("resize", update);
    };
  }, []);

  const scrollToSection = (id: string) => {
    const scroller = scrollRef.current;
    const target = document.getElementById(id);
    if (!scroller || !target) return;
    scroller.scrollTo({ top: target.offsetTop, behavior: "smooth" });
  };

  const jumpToCard = (index: number) => {
    const scroller = scrollRef.current;
    const outer = principlesOuterRef.current;
    if (!scroller || !outer) return;
    const travel = Math.max(1, outer.offsetHeight - scroller.clientHeight);
    const ratio = index / (PRINCIPLES.length - 1);
    scroller.scrollTo({ top: outer.offsetTop + travel * ratio, behavior: "smooth" });
  };

  const activeIndex = Math.min(
    PRINCIPLES.length - 1,
    Math.round(cardProgress * (PRINCIPLES.length - 1))
  );

  const navClass =
    navTone === "hero" ? s.navHero : navTone === "dark" ? s.navDark : s.navLight;

  return (
    <div ref={scrollRef} className={s.scrollRoot}>
      <nav className={`${s.nav} ${navClass}`} aria-label="主导航">
        <a
          href="#top"
          className={s.brandLink}
          onClick={(e) => {
            e.preventDefault();
            scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <span>ECHOAI</span>
          <span className={s.brandSub}>LEGAL WORKSPACE</span>
        </a>

        <div className={s.navRight}>
          <div className={s.navLinks}>
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={s.navAnchor}
                onClick={() => scrollToSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <Link href={loginHref} className={s.navLogin}>
            进入登录
          </Link>
        </div>
      </nav>

      {/* Screen 1: Hero — Shattered Starry Sky 4K Looping Video */}
      <header id="top" ref={heroRef} className={s.hero}>
        <video
          className={s.heroVideo}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          poster="/images/about/shattered-stars.jpg"
          aria-hidden="true"
        >
          <source src="/videos/about/stardust-hero.mp4" type="video/mp4" />
        </video>
        <div className={s.heroScrim} aria-hidden="true" />

        <div className={s.heroInner}>
          <h1 className={s.heroTitle}>
            破碎星辰，
            <br />
            尘埃落定。
          </h1>
          <p className={s.heroSubtitle}>
            EchoAI — 本地优先的企业法务双轨智能文档工作台
          </p>
          <p className={s.heroPoetic}>
            于纷繁条款的碎光里收束秩序，让每一份契约在落章前归于澄明。
          </p>

          <div className={s.heroActions}>
            <Link href="/login?next=%2F%3Fview%3Dhome" className={s.heroPrimary}>
              步入 EchoAI 工作台
              <ArrowRight size={17} />
            </Link>
            <button
              type="button"
              className={s.heroGhost}
              onClick={() => scrollToSection("mission")}
            >
              阅读我们的信条
              <ArrowDown size={15} />
            </button>
          </div>
        </div>

        <button
          type="button"
          className={s.scrollCue}
          aria-label="向下滚动阅读更多"
          onClick={() => scrollToSection("why")}
        >
          <span className={s.scrollLine} />
          <span className={s.scrollDot} />
        </button>
      </header>

      {/* Screen 2: Why We Exist */}
      <section id="why" className={s.paperSection}>
        <div className={s.manifestoInner}>
          <div className={s.sectionEyebrowCenter}>
            <span className={s.eyebrowDot} aria-hidden="true" />
            <span>WHY WE EXIST · 缘起</span>
          </div>
          <h2 className={s.sectionHeading}>
            散落如星屑的条款，不该全凭人力在暗夜里拼凑
          </h2>
          <div className={s.manifestoProse}>
            <p>
              一份重要合同从初稿到用印，往往要穿越漫长的失序：格式错位的往来附件、散落在聊天记录与表格里的审查口径，以及深夜里反复核对违约责任与金额数字的疲惫。
            </p>
            <p>
              条款像<span className={s.emeraldText}>破碎的星辰</span>一样彼此牵连——看似微小的一处删改，可能撬动整份协议的责任上限；一处未被察觉的主体偏差，便足以埋下日后的履约暗礁。而泛泛而谈的通用对话工具，只抛出一堆悬浮在原文之外的建议，既落不回真实纸面，也守不住关键数字的边界。
            </p>
            <p className={s.manifestoClosing}>
              我们打造 EchoAI，是想接住那些散落的微光与隐患——让每一处风险都<span className={s.emeraldText}>有据可循</span>，每一次修订都<span className={s.emeraldText}>清晰落笔</span>，直到所有纷扰<span className={s.emeraldText}>尘埃落定</span>。
            </p>
          </div>
        </div>
      </section>

      {/* Screen 3: What We Build */}
      <section id="build" className={`${s.paperSection} ${s.paperDivider}`}>
        <div className={s.buildInner}>
          <div className={s.buildSplit}>
            <div className={s.buildLead}>
              <div className={s.sectionEyebrow}>
                <span className={s.eyebrowRule} aria-hidden="true" />
                <span>WHAT WE BUILD · 双轨秩序</span>
              </div>
              <h2 className={s.sectionHeading}>
                将失序的审改，收束为可信、留痕的双轨秩序
              </h2>
            </div>
            <div className={s.buildProse}>
              <p>
                EchoAI 把「<span className={s.emeraldText}>对话式审查</span>」与「<span className={s.emeraldText}>拟真 A4 合同画布</span>」安放在同一视野之内。左侧收拢风险脉络与规则出处，右侧实时落笔红删绿增与条款级批注，让思考与定稿不再割裂。
              </p>
              <p>
                当外部合同导入的瞬间，系统在静默中完成去噪与稳定条款树切分，由后台 Intent Router 自动检索本地 FTS5 知识库与企业 Playbook，无需你在前台面对繁杂的模型与选库开关。
              </p>
              <p>
                待所有修订落定，正文版本与审计轨迹彻底解耦，并由服务端<span className={s.emeraldText}>高风险清零门禁</span>把守最后一道关口——不留悬而未决的隐患，只交付经得起复盘的定稿。
              </p>
            </div>
          </div>

          <div className={s.pillars}>
            {PILLARS.map((pillar, idx) => (
              <div key={pillar.title}>
                <div className={s.pillarHeader}>
                  <span className={s.pillarIndex}>0{idx + 1}</span>
                  <div className={s.pillarRule} aria-hidden="true" />
                </div>
                <h3 className={s.pillarTitle}>{pillar.title}</h3>
                <p className={s.pillarDesc}>{pillar.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Screen 4: Mission & Vision — Pristine Mirror Water Interlude */}
      <section id="mission" ref={missionRef} className={s.missionSection}>
        <div className={s.missionBackdrop} aria-hidden="true" />
        <div className={s.missionScrim} aria-hidden="true" />

        <div className={s.missionInner}>
          <div className={s.missionBlock}>
            <p className={s.missionQuote}>
              收束纷繁条款中的破碎微光，
              <br />
              让专业法务在尘埃落定处从容落章。
            </p>
            <p className={s.missionCaption}>使命 · MISSION</p>
          </div>

          <div className={s.missionDivider} aria-hidden="true">
            <span className={s.missionHairline} />
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 0.5L9.7 6.3L15.5 8L9.7 9.7L8 15.5L6.3 9.7L0.5 8L6.3 6.3L8 0.5Z"
                fill="currentColor"
              />
            </svg>
            <span className={s.missionHairline} />
          </div>

          <div className={s.missionBlock}>
            <p className={s.missionQuote}>
              成为每一家企业触手可及、
              <br />
              本地可信、静水流深的智能法务基石。
            </p>
            <p className={s.missionCaption}>愿景 · VISION</p>
          </div>
        </div>
      </section>

      {/* Screen 5: Principles — Sticky Scroll-Driven Horizontal Track */}
      <section id="principles" ref={principlesOuterRef} className={s.principlesOuter}>
        <div className={s.principlesSticky}>
          <div className={s.principlesHeader}>
            <h2 className={s.sectionHeading}>
              尘埃落定之前，我们绝不妥协的五条准则
            </h2>
            <p className={s.principlesSub}>
              比起喧嚣的概念演示，我们更在意你在签章前的最后十分钟，是否能感到笃定与安宁。
            </p>
          </div>

          <div ref={viewportRef} className={s.cardsViewport}>
            <div
              ref={trackRef}
              className={s.cardsTrack}
              style={{ transform: `translate3d(${-(cardProgress * maxShift).toFixed(1)}px, 0, 0)` }}
            >
              {PRINCIPLES.map((item) => (
                <article key={item.index} className={s.principleCard}>
                  <span className={s.cardIndex}>{item.index}</span>
                  <span className={s.cardEnglish}>{item.tag}</span>
                  <h3 className={s.cardTitle}>{item.title}</h3>
                  <div className={s.cardRule} aria-hidden="true" />
                  <p className={s.cardBody}>{item.body}</p>
                </article>
              ))}
            </div>
          </div>

          <div className={s.progressRow} role="tablist" aria-label="核心原则切换">
            {PRINCIPLES.map((item, idx) => (
              <button
                key={item.index}
                type="button"
                role="tab"
                aria-selected={activeIndex === idx}
                aria-label={`查看第 ${idx + 1} 条原则：${item.title}`}
                className={`${s.progressDot} ${activeIndex === idx ? s.progressDotActive : ""}`}
                onClick={() => jumpToCard(idx)}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Screen 6: Our Story */}
      <section id="story" ref={storyRef} className={s.story}>
        <div className={s.storyInner}>
          <div className={s.storyStatement}>
            <div className={s.storyEyebrow}>
              <span className={s.storyEyebrowRule} aria-hidden="true" />
              <span>OUR BELIEF · 尘埃落定</span>
            </div>
            <h2 className={s.storyHeading}>
              <span>我们相信，</span>
              <span>技术可以承担繁琐，</span>
              <span>
                而<em className={s.storyEmphasis}>判断</em>，始终属于人。
              </span>
            </h2>
            <p className={s.storySub}>
              把暗处散落的星屑风险悉数摊开，再将落章的定夺完完整整交还给你。
            </p>
          </div>

          <aside className={s.storyNote} aria-label="来自 EchoAI 团队的短笺">
            <p className={s.storyNoteSalutation}>致每一位与条款对望的法务同行：</p>
            <div className={s.storyNoteBody}>
              <p>
                在效率与底线的夹缝里，企业法务真正缺的从来不是又一个泛泛而谈的对话框，而是一张能把纷乱收束为秩序的纸面工作台。
              </p>
              <p>
                我们从本地索引、条款原文溯源写到高风险清零门禁，只为让你在合上合同的那一刻，听见尘埃落定的笃定回响。
              </p>
            </div>
            <div className={s.storyNoteFooter}>
              <div>
                <div className={s.storySigName}>EchoAI 团队</div>
                <div className={s.storySigMeta}>Local-First Legal Engineering · 2026</div>
              </div>
              <svg
                className={s.storySeal}
                width="36"
                height="36"
                viewBox="0 0 36 36"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="18" cy="18" r="16.5" stroke="currentColor" strokeWidth="1" strokeDasharray="2.5 2.5" />
                <path
                  d="M18 8.5L19.9 16.1L27.5 18L19.9 19.9L18 27.5L16.1 19.9L8.5 18L16.1 16.1L18 8.5Z"
                  fill="currentColor"
                />
              </svg>
            </div>
          </aside>
        </div>
      </section>

      {/* Screen 7: Future */}
      <section id="future" ref={futureRef} className={s.futureSection}>
        <div className={s.futureBackdrop} aria-hidden="true" />
        <div className={s.futureScrim} aria-hidden="true" />
        <div className={s.futureCard}>
          <h2 className={s.futureHeading}>
            当每一处分歧归位，契约便拥有了穿越时间的分量
          </h2>
          <div className={s.futureProse}>
            <p>
              我们仍在持续打磨从多形态合同解析、企业知识库热更新，到跨部门条款协同与全链路审计回放的每一处细节。
            </p>
            <p>
              无论你是独自把关的资深法务，还是需要统一合规尺度的企业团队，EchoAI 都愿把繁重的工程约束收进暗夜，把清澈、可控的审改体验留在你指尖。
            </p>
          </div>
        </div>
      </section>

      {/* Screen 8: Start Here CTA */}
      <section className={s.ctaSection}>
        <div className={s.ctaInner}>
          <h2 className={s.sectionHeading}>
            让下一次合同落章，始于从容，终于确信
          </h2>
          <p className={s.ctaSub}>
            步入 EchoAI 工作台，亲自体验本地优先、原文可溯源、高风险清零把关的智能合同审改闭环。
          </p>

          <div className={s.ctaButtons}>
            <Link href={loginHref} className={s.ctaPrimary}>
              立即进入工作台
              <ArrowRight size={17} />
            </Link>
            <Link href={loginHref} className={s.ctaSecondary}>
              使用体验账号试用
            </Link>
          </div>

          <div className={s.ctaSignoffRule} aria-hidden="true" />
          <p className={s.ctaSignoff}>破碎星辰，终将尘埃落定。</p>
          <p className={s.ctaTagline}>EchoAI · 智能审查 · 精准修订 · 全程留痕</p>
        </div>
      </section>

      {/* Footer */}
      <footer className={s.footer}>
        <div className={s.footerInner}>
          <div className={s.footerTop}>
            <div className={s.footerBrand}>ECHOAI</div>
            <div className={s.footerLinks}>
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={s.footerLink}
                  onClick={() => scrollToSection(item.id)}
                >
                  {item.label}
                </button>
              ))}
              <Link href={loginHref} className={s.footerLink}>
                登录工作台
              </Link>
            </div>
          </div>

          <p className={s.footerStatement}>破碎星辰，尘埃落定。让每一份契约，都经得起推敲。</p>
          <div className={s.footerBottom}>
            © 2026 EchoAI · Local-First Enterprise Legal Workspace
          </div>
        </div>
      </footer>
      {/* Restore the server-rendered scroll container before React hydrates. */}
      <script dangerouslySetInnerHTML={{ __html: `
        (() => {
          const key = "echoai:about:scrollTop";
          const top = sessionStorage.getItem(key);
          sessionStorage.removeItem(key);
          if (top !== null && performance.getEntriesByType("navigation")[0]?.type === "reload") {
            document.currentScript.parentElement.scrollTo({ top: Number(top), behavior: "instant" });
          }
        })();
      ` }} />
    </div>
  );
}

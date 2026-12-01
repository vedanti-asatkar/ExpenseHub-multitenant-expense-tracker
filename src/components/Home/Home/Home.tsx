import styles from "./Home.module.css";
import { Image } from "../../../ui/Image";
import { Client } from "../Client";
import { Comparison } from "../Comparison";
import { FAQs } from "../FAQs";
import { Features } from "../Features";
import { Hero } from "../Hero";
import { Integrations } from "../Integrations";
import { Nav } from "../Nav";
import { Overview } from "../Overview";
import { Pricing } from "../Pricing";
import { ReadyToInvestFooter } from "../ReadyToInvestFooter";
import { Security } from "../Security";
import { Stats } from "../Stats";
import { Step } from "../Step";
import { Testimonial } from "../Testimonial";
import { UseCases } from "../UseCases";

export function Home() {
  return (
    <div className={styles.div649} id={"main"} data-framecoded-state={"t1s1647"}>
      <section
        className={styles.getItForSection}
        data-layout-template={"true"}
        data-framecoded-state={"t1s1649"}
      >
        <div className={styles.div17}>
          <div className={styles.div16}>
            <Nav />
          </div>
        </div>
        <div className={styles.cloudImage}>
          <main className={styles.smarterDecisionsStart} data-framecoded-state={"t1s1682"}>
            <Hero />
            <Client />
            <Comparison />
            <Features />
            <Overview />
            <Step />
            <Security />
            <UseCases />
            <Integrations />
            <Stats />
            <Testimonial />
            <Pricing />
            <FAQs />
            <div className={styles.div582}>
              <div
                className={styles.div581}
                data-build={"smooth-scroll-prod-20261005-01"}
                aria-hidden={"true"}
                data-smooth-scroll-host={""}
              ></div>
            </div>
          </main>
          <div className={styles.div592}>
            <div className={styles.div591}>
              <div className={styles.div583}></div>
              <div className={styles.div584}></div>
              <div className={styles.div585}></div>
              <div className={styles.div586}></div>
              <div className={styles.div587}></div>
              <div className={styles.div588}></div>
              <div className={styles.div589}></div>
              <div className={styles.div590}></div>
            </div>
          </div>
        </div>
        <div className={styles.div594} id={"overlay"}></div>
        <div className={styles.div595}></div>
        <div className={styles.div643} data-framecoded-state={"t1s3066"}>
          <div className={styles.bGImage31}>
            <ReadyToInvestFooter />
          </div>
        </div>
        <div className={styles.getItFor}>
          <a
            href={"/"}
            target={"_blank"}
            rel="noopener noreferrer"
            className={styles.getItButton}
          >
            <div className={styles.textWrap}>
              <div className={styles.getItFor2}>
                <p className={styles.getItFor3} dir={"auto"}>
                  Start free
                </p>
              </div>
              <div className={styles.getItFor4}>
                <p className={styles.getItFor5} dir={"auto"}>
                  Start free
                </p>
              </div>
            </div>
            <div className={styles.iconWrap6}>
              <div className={styles.icon369}>
                <div className={styles.icon370}>
                  <Image
                    className={styles.icon371}
                    src={"/assets/JCDk8i61Ec1N2laCFRxqdUPv0sM-2352e628cb.svg"}
                    alt={"Icon"}
                    width={21}
                    height={21}
                  />
                </div>
              </div>
            </div>
          </a>
        </div>
      </section>
    </div>
  );
}

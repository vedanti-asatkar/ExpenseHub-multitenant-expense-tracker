import styles from "./Hero.module.css";
import { Image } from "../../../ui/Image";
import Link from "next/link";
export function Hero() {
  return (
    <section className={styles.hero}>
      <div className={styles.finance}>
        <div className={styles.finance2} id={"image"}>
          <div className={styles.top} id={"content"}>
            <div className={styles.titleShortDescription}>
              <div className={styles.title}>
                <div className={styles.finance3} data-framecoded-motion={"r17"}>
                  <h1 className={styles.h1} dir={"auto"}>
                    Expense
                  </h1>
                </div>
                <div className={styles.icon10}>
                  <div className={styles.icon11} data-framecoded-motion={"r1a"}>
                    <div className={styles.icon12}>
                      <Image
                        className={styles.icon13}
                        src={"/assets/MvCoibXjquEPyTLgOctzXJU-7733095245.png"}
                        alt={"Icon"}
                        width={400}
                        height={400}
                        srcSet={
                          "/assets/MvCoibXjquEPyTLgOctzXJU-4003ffc5f1.png 200w, /assets/MvCoibXjquEPyTLgOctzXJU-d8f1fe8f84.png 400w, /assets/MvCoibXjquEPyTLgOctzXJU-ebdfc93485.png 800w"
                        }
                        sizes={"(max-width: 400px) 100vw, 400px"}
                      />
                    </div>
                  </div>
                </div>
                <div className={styles.platform} data-framecoded-motion={"r1d"}>
                  <h1 className={styles.h12} dir={"auto"}>
                    Hub
                  </h1>
                </div>
                <div className={styles.iD02} id={"image-hide"}></div>
              </div>
              <div className={styles.optimizeYourInvestments} data-framecoded-motion={"r1h"}>
                <p className={styles.optimizeYourInvestments2} dir={"auto"}>
                  Track every expense across your organization — tenant-isolated, role-aware, and backed by AWS.
                </p>
              </div>
            </div>
            <div className={styles.buttons} data-framecoded-motion={"r25"}>
              <div className={styles.getStartedNow}>
                <div className={styles.getStartedNow2}>
                  <Link
                    href={"/sign-up"}
                    className={styles.default_6}
                    data-border={"true"}
                    data-highlight={"true"}
                    tabIndex={0}
                    data-framecoded-trigger={"hg3bdec"}
                  >
                    <div
                      className={styles.icon14}
                      data-border={"true"}
                      data-framecoded-state={"hg3bdecs0"}
                    >
                      <div
                        className={styles.icon15}
                        data-framecoded-state={"hg3bdecs0_0"}
                        data-framecoded-motion={"r1m"}
                      >
                        <div className={styles.icon16}>
                          <div className={styles.icon17}>
                            <Image
                              className={styles.icon18}
                              src={"/assets/RXZaWpPO8xqy7UXViVlRYw1NH14-53afde291f.svg"}
                              alt={"Icon"}
                              width={13}
                              height={9}
                            />
                          </div>
                        </div>
                      </div>
                      <div className={styles.defaultTitle2} data-framecoded-state={"hg3bdecs0_1"}>
                        <p className={styles.getStartedNow3} dir={"auto"}>
                          Get started now
                        </p>
                      </div>
                      <div className={styles.icon19} data-framecoded-state={"hg3bdecs0_2"}>
                        <div className={styles.icon20}>
                          <div className={styles.icon21}>
                            <Image
                              className={styles.icon22}
                              src={"/assets/RXZaWpPO8xqy7UXViVlRYw1NH14-53afde291f.svg"}
                              alt={"Icon"}
                              width={13}
                              height={9}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </Link>
                </div>
              </div>
              <div className={styles.viewDemo}>
                <div className={styles.viewDemo2}>
                  <Link
                    href={"/request-demo"}
                    className={styles.default_7}
                    data-highlight={"true"}
                    data-reset={"button"}
                    tabIndex={0}
                    data-framecoded-trigger={"hsymmk0"}
                    data-framecoded-state={"hsymmk0sroot"}
                  >
                    <div className={styles.title2}>
                      <div className={styles.defaultTitle3}>
                        <p
                          className={styles.viewDemo3}
                          dir={"auto"}
                          data-framecoded-state={"hsymmk0s0_0_0"}
                        >
                          View demo
                        </p>
                      </div>
                      <div className={styles.hoverTitle}>
                        <p className={styles.viewDemo4} dir={"auto"}>
                          View demo
                        </p>
                      </div>
                    </div>
                  </Link>
                </div>
              </div>
            </div>
            <div className={styles.list} data-framecoded-motion={"r2z"}>
              <div className={styles.p495}>
                <div className={styles.icon23}>
                  <div className={styles.fit}>
                    <div className={styles.icon24}>
                      <div className={styles.icon25}>
                        <div className={styles.icon26}>
                          <Image
                            className={styles.icon27}
                            src={"/assets/DR5ESv57oR37TVFwEH7Mx1yI0-bb7dbe1719.svg"}
                            alt={"Icon"}
                            width={19}
                            height={18}
                          />
                        </div>
                      </div>
                    </div>
                    <div className={styles.fitText}>
                      <p className={styles.p4952} dir={"auto"}>
                        4.9/5 Rating
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className={styles.line}></div>
              <div className={styles.bankLevelSecurity}>
                <div className={styles.icon28}>
                  <div className={styles.fit2}>
                    <div className={styles.icon29}>
                      <div className={styles.icon30}>
                        <div className={styles.icon31}>
                          <Image
                            className={styles.icon32}
                            src={"/assets/TPz3R1Zrox75UYaGWia5OJWG0LY-750a015543.svg"}
                            alt={"Icon"}
                            width={17}
                            height={18}
                          />
                        </div>
                      </div>
                    </div>
                    <div className={styles.fitText2}>
                      <p className={styles.bankLevelSecurity2} dir={"auto"}>
                        Bank-level security
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className={styles.line2}></div>
              <div className={styles.realTimeAI}>
                <div className={styles.icon33}>
                  <div className={styles.fit3}>
                    <div className={styles.icon34}>
                      <div className={styles.icon35}>
                        <div className={styles.icon36}>
                          <Image
                            className={styles.icon37}
                            src={"/assets/yMT4mMoFpKnWs2yU5HHxgRIdrc-291376d1a1.svg"}
                            alt={"Icon"}
                            width={13}
                            height={20}
                          />
                        </div>
                      </div>
                    </div>
                    <div className={styles.fitText3}>
                      <p className={styles.realTimeAI2} dir={"auto"}>
                        Real-time AI insights
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={styles.bottom} data-framecoded-motion={"r35"}>
            <div className={styles.dashboard}>
              <div
                className={styles.dashboard2}
                data-border={"true"}
                id={"content-hide"}
                data-framecoded-motion={"r33"}
              >
                <div className={styles.dashboard3}>
                  <Image
                    className={styles.dashboard4}
                    src={"/assets/DyMdJq1T1QOvaqt7lS1v7R7bwI-7d6b660a14.jpg"}
                    alt={"Dashboard"}
                    width={1600}
                    height={927}
                    srcSet={
                      "/assets/DyMdJq1T1QOvaqt7lS1v7R7bwI-176239b8a4.jpg 512w,/assets/DyMdJq1T1QOvaqt7lS1v7R7bwI-7918f62ea4.jpg 1024w,/assets/DyMdJq1T1QOvaqt7lS1v7R7bwI-7d6b660a14.jpg 1600w"
                    }
                    sizes={
                      "(min-width: 1200px) max(min(min(100vw, 1260px) - 60px, 1060px), 1px), (min-width: 810px) and (max-width: 1199.98px) max(min(min(100vw, 1260px) - 40px, 1060px), 1px), (max-width: 809.98px) max(min(min(100vw, 1260px) - 32px, 1060px), 1px)"
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className={styles.cloud01}>
        <div className={styles.cloudImage2}>
          <Image
            className={styles.cloudImage3}
            src={"/assets/Rorgfh4qpKNsZyFzGNQ9wt5C0i4-7031b45f0a.png"}
            alt={"Cloud Image"}
            width={1185}
            height={689}
            srcSet={
              "/assets/Rorgfh4qpKNsZyFzGNQ9wt5C0i4-3ddfc84ff5.png 512w,/assets/Rorgfh4qpKNsZyFzGNQ9wt5C0i4-64f20551e9.png 1024w,/assets/Rorgfh4qpKNsZyFzGNQ9wt5C0i4-7031b45f0a.png 1185w"
            }
            sizes={
              "(min-width: 1200px) 601.9594px, (min-width: 810px) and (max-width: 1199.98px) 601.9594px, (max-width: 809.98px) 601.9594px"
            }
          />
        </div>
      </div>
      <div className={styles.cloud02}>
        <div className={styles.cloudImage4}>
          <Image
            className={styles.cloudImage5}
            src={"/assets/fLN6Wx8BsWTV2MkQDeC8mB2BQKA-a84335ead6.png"}
            alt={"Cloud Image"}
            width={1186}
            height={548}
            srcSet={
              "/assets/fLN6Wx8BsWTV2MkQDeC8mB2BQKA-475ee38d0a.png 512w,/assets/fLN6Wx8BsWTV2MkQDeC8mB2BQKA-e2740ba04c.png 1024w,/assets/fLN6Wx8BsWTV2MkQDeC8mB2BQKA-a84335ead6.png 1186w"
            }
            sizes={
              "(min-width: 1200px) 519.4161px, (min-width: 810px) and (max-width: 1199.98px) 519.4161px, (max-width: 809.98px) 519.4161px"
            }
          />
        </div>
      </div>
      <div className={styles.cloud03}>
        <div className={styles.cloudImage6}>
          <Image
            className={styles.cloudImage7}
            src={"/assets/lSZuKptayJeB4Xcw10qjE7IisQw-b59e4ec57a.png"}
            alt={"Cloud Image"}
            width={1192}
            height={714}
            srcSet={
              "/assets/lSZuKptayJeB4Xcw10qjE7IisQw-8d33f35d2a.png 512w,/assets/lSZuKptayJeB4Xcw10qjE7IisQw-30a4fa87a7.png 1024w,/assets/lSZuKptayJeB4Xcw10qjE7IisQw-b59e4ec57a.png 1192w"
            }
            sizes={
              "(min-width: 1200px) 584.3137px, (min-width: 810px) and (max-width: 1199.98px) 584.3137px, (max-width: 809.98px) 584.3137px"
            }
          />
        </div>
      </div>
      <div
        className={styles.decorationImage}
        data-framecoded-state={"t0s115"}
        data-framecoded-motion={"r3l"}
      >
        <div className={styles.wrap}>
          <div className={styles.decorationImage2} data-framecoded-motion={"r3j"}>
            <div className={styles.decorationImage3}>
              <Image
                className={styles.decorationImage4}
                src={"/assets/OH5Re0X1fnTabOLoEQYYNvYZWdQ-6cbb480a03.png"}
                alt={"Decoration Image"}
                width={1960}
                height={767}
                srcSet={
                  "/assets/OH5Re0X1fnTabOLoEQYYNvYZWdQ-2c8c8438fb.png 512w,/assets/OH5Re0X1fnTabOLoEQYYNvYZWdQ-b84594e94f.png 1024w,/assets/OH5Re0X1fnTabOLoEQYYNvYZWdQ-6cbb480a03.png 1960w"
                }
                sizes={
                  "(min-width: 1200px) max(100vw + 20px, 1px), (min-width: 810px) and (max-width: 1199.98px) max(100vw + 20px, 1px), (max-width: 809.98px) max(100vw + 20px, 1px)"
                }
              />
            </div>
          </div>
        </div>
      </div>
      <div className={styles.bGItem}>
        <div className={styles.bGImage}>
          <div className={styles.bGImage2}>
            <Image
              className={styles.bGImage3}
              src={"/assets/QonQfzdUmEwRaww2TW9LW9ODvR0-c66095a54f.jpg"}
              alt={"BG Image"}
              width={1920}
              height={1600}
              srcSet={
                "/assets/QonQfzdUmEwRaww2TW9LW9ODvR0-f72792e503.jpg 512w,/assets/QonQfzdUmEwRaww2TW9LW9ODvR0-de255a738a.jpg 1024w,/assets/QonQfzdUmEwRaww2TW9LW9ODvR0-c66095a54f.jpg 1920w"
              }
              sizes={
                "(min-width: 1200px) max(100vw, 1px), (min-width: 810px) and (max-width: 1199.98px) max(100vw, 1px), (max-width: 809.98px) max(100vw, 1px)"
              }
            />
          </div>
        </div>
      </div>
      <div className={styles.bGBottom}></div>
    </section>
  );
}

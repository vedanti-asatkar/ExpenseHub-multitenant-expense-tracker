import styles from "./Step.module.css";
import { Image } from "../../../ui/Image";

export function Step() {
  return (
    <section className={styles.step}>
      <div className={styles.startInvestingIn}>
        <div className={styles.startInvestingIn2}>
          <div className={styles.left4} data-framecoded-motion={"rf2"}>
            <div className={styles.top10}>
              <div className={styles.howItWorks}>
                <div className={styles.default_12} data-border={"true"}>
                  <div className={styles.howItWorks2}>
                    <p className={styles.howItWorks3} dir={"auto"}>
                      How it works
                    </p>
                  </div>
                </div>
              </div>
              <div className={styles.startInvestingIn3}>
                <h2 className={styles.h24} dir={"auto"}>
                  Start tracking in minutes
                </h2>
              </div>
              <div className={styles.connectYourAccounts}>
                <p className={styles.connectYourAccounts2} dir={"auto"}>
                  Create an organization, invite your team, and record expenses with receipts
                  with confidence.
                </p>
              </div>
            </div>
            <div className={styles.bottom8}>
              <div className={styles.p100}>
                <div className={styles.p1002}>
                  <div className={styles.default_13}>
                    <div className={styles.p1003}>
                      <h3 className={styles.h32} dir={"auto"}>
                        100%
                      </h3>
                    </div>
                    <div className={styles.secureEncryptedData}>
                      <p className={styles.secureEncryptedData2} dir={"auto"}>
                        Secure, encrypted data protection
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className={styles.p2Minutes}>
                <div className={styles.p2Minutes2}>
                  <div className={styles.default_14}>
                    <div className={styles.p2Minutes3}>
                      <h3 className={styles.h33} dir={"auto"}>
                        2 Minutes
                      </h3>
                    </div>
                    <div className={styles.setUpTo}>
                      <p className={styles.setUpTo2} dir={"auto"}>
                        Set up to connect and begin instantly
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={styles.div226}>
            <div className={styles.div225} data-framecoded-motion={"rfz"}>
              <div className={styles.connectYourAccounts3} data-highlight={"true"}>
                <div className={styles.top11}>
                  <div className={styles.step01}>
                    <div className={styles.active} data-highlight={"true"} tabIndex={0}>
                      <div className={styles.step012} data-framecoded-motion={"rf4"}>
                        <p
                          className={styles.step013}
                          dir={"auto"}
                          data-framecoded-state={"t0s539"}
                          data-framecoded-motion={"rf3"}
                        >
                          Step 01
                        </p>
                      </div>
                      <div className={styles.el14} data-name={"1"}>
                        <div className={styles.div215}>
                          <div className={styles.div214} data-framecoded-motion={"rf5"}></div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className={styles.step02}>
                    <div
                      className={styles.default_15}
                      data-highlight={"true"}
                      tabIndex={0}
                      data-framecoded-trigger={"hd4pcao"}
                    >
                      <div className={styles.step022} data-framecoded-motion={"rfb"}>
                        <p
                          className={styles.step023}
                          dir={"auto"}
                          data-framecoded-state={"hd4pcaos0_0"}
                          data-framecoded-motion={"rfa"}
                        >
                          Step 02
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className={styles.step03}>
                    <div
                      className={styles.default_16}
                      data-highlight={"true"}
                      tabIndex={0}
                      data-framecoded-trigger={"h1n9sryq"}
                    >
                      <div className={styles.step032}>
                        <p
                          className={styles.step033}
                          dir={"auto"}
                          data-framecoded-state={"t2s3790"}
                          data-framecoded-motion={"rfe"}
                        >
                          Step 03
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className={styles.bottomLine}></div>
                  <div className={styles.leftLine} data-border={"true"}></div>
                  <div className={styles.rightLine} data-border={"true"}></div>
                  <div className={styles.gradOverlay}></div>
                </div>
                <div className={styles.bottom9} data-border={"true"}>
                  <div className={styles.connectYourAccounts4}>
                    <div className={styles.connectYourAccounts5}>
                      <div className={styles.vector20} data-framecoded-motion={"rfp"}>
                        <div className={styles.vector21}>
                          <Image
                            className={styles.vector22}
                            src={"/assets/ykcQXfkRR4KTqMLXTbg0T9PB8zk-8a32bd8af6.png"}
                            alt={"Vector"}
                            width={1350}
                            height={600}
                            srcSet={
                              "/assets/ykcQXfkRR4KTqMLXTbg0T9PB8zk-24a8a184a2.png 512w,/assets/ykcQXfkRR4KTqMLXTbg0T9PB8zk-71b55c0334.png 1024w,/assets/ykcQXfkRR4KTqMLXTbg0T9PB8zk-8a32bd8af6.png 1350w"
                            }
                            sizes={"calc(max((min(100vw, 1260px) - 130px) / 1.8, 1px) - 92px)"}
                          />
                        </div>
                      </div>
                      <div className={styles.titleDescription2}>
                        <div className={styles.connectYourAccounts6} data-framecoded-motion={"rfr"}>
                          <h4 className={styles.h43} dir={"auto"}>
                            Connect your accounts
                          </h4>
                        </div>
                        <div className={styles.securelyLinkYour} data-framecoded-motion={"rft"}>
                          <p className={styles.securelyLinkYour2} dir={"auto"}>
                            Sign in with Clerk and pick the organization you are working in.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

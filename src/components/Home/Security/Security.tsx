import styles from "./Security.module.css";
import { Image } from "../../../ui/Image";
import Link from "next/link";
import { EndToEnd } from "../EndToEnd";

export function Security() {
  return (
    <section className={styles.security}>
      <div className={styles.yourDataIs}>
        <div className={styles.yourDataIs2}>
          <div className={styles.div230}>
            <div className={styles.left5} data-framecoded-motion={"rg9"}>
              <div className={styles.vector23}>
                <div className={styles.vector24}>
                  <div className={styles.vector25}>
                    <div className={styles.vector26}>
                      <Image
                        className={styles.vector27}
                        src={"/assets/ShWpChwHKJXjkAo8ZPOmvydAuFE-9c4f3dd597.png"}
                        alt={"Vector"}
                        width={1480}
                        height={1160}
                        srcSet={
                          "/assets/ShWpChwHKJXjkAo8ZPOmvydAuFE-87e5a8079b.png 512w,/assets/ShWpChwHKJXjkAo8ZPOmvydAuFE-1615461534.png 1024w,/assets/ShWpChwHKJXjkAo8ZPOmvydAuFE-9c4f3dd597.png 1480w"
                        }
                        sizes={
                          "(min-width: 1200px) calc(max((min(100vw, 1260px) - 130px) / 1.8, 1px) - 120px), (min-width: 810px) and (max-width: 1199.98px) calc(max((min(100vw, 1260px) - 70px) / 1.8, 1px) - 40px), (max-width: 809.98px) calc(min(100vw, 1260px) - 72px)"
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={styles.yourDataIs3}>
            <div className={styles.right4} data-framecoded-motion={"rhx"}>
              <div className={styles.top12}>
                <div className={styles.securityCompliance}>
                  <div className={styles.default_17} data-border={"true"}>
                    <div className={styles.securityCompliance2}>
                      <p className={styles.securityCompliance3} dir={"auto"}>
                        Security &amp; compliance
                      </p>
                    </div>
                  </div>
                </div>
                <div className={styles.yourDataIs4}>
                  <h2 className={styles.h25} dir={"auto"}>
                    Your data is protected at every level
                  </h2>
                </div>
                <div className={styles.getStartedNow4}>
                  <div className={styles.getStartedNow5}>
                    <Link
                      href={"/pricing"}
                      className={styles.dark3}
                      data-border={"true"}
                      data-highlight={"true"}
                      tabIndex={0}
                      data-framecoded-trigger={"hgxa6h9"}
                    >
                      <div
                        className={styles.icon97}
                        data-border={"true"}
                        data-framecoded-state={"hgxa6h9s0"}
                      >
                        <div
                          className={styles.icon98}
                          data-framecoded-state={"hgxa6h9s0_0"}
                          data-framecoded-motion={"rgk"}
                        >
                          <div className={styles.icon99}>
                            <div className={styles.icon100}>
                              <Image
                                className={styles.icon101}
                                src={"/assets/RXZaWpPO8xqy7UXViVlRYw1NH14-53afde291f.svg"}
                                alt={"Icon"}
                                width={13}
                                height={9}
                              />
                            </div>
                          </div>
                        </div>
                        <div className={styles.defaultTitle7} data-framecoded-state={"hgxa6h9s0_1"}>
                          <p className={styles.getStartedNow6} dir={"auto"}>
                            Get started now
                          </p>
                        </div>
                        <div className={styles.icon102} data-framecoded-state={"hgxa6h9s0_2"}>
                          <div className={styles.icon103}>
                            <div className={styles.icon104}>
                              <Image
                                className={styles.icon105}
                                src={"/assets/RXZaWpPO8xqy7UXViVlRYw1NH14-53afde291f.svg"}
                                alt={"Icon"}
                                width={13}
                                height={9}
                              />
                            </div>
                          </div>
                        </div>
                        <p className={styles.getStartedNow7} dir={"auto"}>
                          Get started now
                        </p>
                      </div>
                      <div className={styles.icon106}>
                        <div className={styles.icon107}>
                          <div className={styles.icon108}>
                            <Image
                              className={styles.icon109}
                              src={"/assets/RXZaWpPO8xqy7UXViVlRYw1NH14-53afde291f.svg"}
                              alt={"Icon"}
                              width={13}
                              height={9}
                            />
                          </div>
                        </div>
                      </div>
                    </Link>
                  </div>
                </div>
              </div>
              <div className={styles.bottom10}>
                <EndToEnd endToEnd={"End-to-end encryption"} endToEnd2={"End-to-end encryption"} />
                <EndToEnd
                  endToEnd={"Secure data infrastructure"}
                  endToEnd2={"Secure data infrastructure"}
                />
                <EndToEnd
                  endToEnd={"Privacy-first approach"}
                  endToEnd2={"Privacy-first approach"}
                />
                <EndToEnd endToEnd={"Compliance standards"} endToEnd2={"Compliance standards"} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

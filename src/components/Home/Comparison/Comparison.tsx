import styles from "./Comparison.module.css";
import { Image } from "../../../ui/Image";
import { Icon } from "../Icon";

export function Comparison() {
  return (
    <section className={styles.comparison}>
      <div className={styles.smarterDecisionsStart2}>
        <div className={styles.smarterDecisionsStart3}>
          <div className={styles.top2} data-framecoded-motion={"r5t"}>
            <div className={styles.smarterDecisionsStart4}>
              <h2 className={styles.h2} dir={"auto"}>
                Every expense, one clean ledger
              </h2>
            </div>
          </div>
          <div className={styles.div101}>
            <div className={styles.div100} data-framecoded-motion={"r7o"}>
              <div className={styles.before3}>
                <div className={styles.before2}>
                  <div className={styles.top3}>
                    <div className={styles.bGOverlayTop}></div>
                    <div className={styles.whiteLine}></div>
                    <div className={styles.before} data-border={"true"}>
                      <div className={styles.beforeFintechX}>
                        <p className={styles.beforeFintechX2} dir={"auto"}>
                          Before ExpenseHub
                        </p>
                      </div>
                    </div>
                    <div className={styles.center}>
                      <div className={styles.vector}>
                        <div className={styles.vector2}>
                          <Image
                            className={styles.vector3}
                            src={"/assets/BepIwACX380EUEqBMK5sdcQgh3k-39db1be82c.png"}
                            alt={"Vector"}
                            width={390}
                            height={480}
                            srcSet={
                              "/assets/BepIwACX380EUEqBMK5sdcQgh3k-74cbd3c9e2.png 195w, /assets/BepIwACX380EUEqBMK5sdcQgh3k-cd4be03f27.png 390w, /assets/BepIwACX380EUEqBMK5sdcQgh3k-f384f5f6a5.png 780w"
                            }
                            sizes={"(max-width: 390px) 100vw, 390px"}
                          />
                        </div>
                      </div>
                    </div>
                    <div className={styles.after} data-border={"true"}>
                      <div className={styles.afterFintechX}>
                        <p className={styles.afterFintechX2} dir={"auto"}>
                          After ExpenseHub
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className={styles.bottom3} data-border={"true"}>
                    <div className={styles.p68}>
                      <div className={styles.titleDescription}>
                        <div className={styles.challengesOfManaging}>
                          <h3 className={styles.h3} dir={"auto"}>
                            <span className={styles.challengesOfManaging2}>
                              Challenges of managing{" "}
                            </span>
                            <span className={styles.investmentsToday}>expenses today</span>
                          </h3>
                        </div>
                        <div className={styles.list2}>
                          <Icon
                            financialDataIs={
                              "Financial data is spread across platforms and is hard to understand"
                            }
                          />
                          <Icon
                            financialDataIs={
                              "Lack of clear direction for buy, hold, or sell decisions"
                            }
                          />
                          <Icon
                            financialDataIs={"Tracking expenses in spreadsheets takes time and effort"}
                          />
                          <Icon
                            financialDataIs={
                              "Decisions based on incomplete or outdated information"
                            }
                          />
                        </div>
                      </div>
                      <div className={styles.bottom2}>
                        <div className={styles.p682} data-border={"true"}>
                          <div className={styles.p683}>
                            <h4 className={styles.h4} dir={"auto"}>
                              68%
                            </h4>
                          </div>
                          <div className={styles.financialDataConfusion}>
                            <p className={styles.financialDataConfusion2} dir={"auto"}>
                              Spreadsheet sprawl
                            </p>
                          </div>
                        </div>
                        <div className={styles.p55} data-border={"true"}>
                          <div className={styles.p552}>
                            <h4 className={styles.h42} dir={"auto"}>
                              55%
                            </h4>
                          </div>
                          <div className={styles.poorDataUnderstanding}>
                            <p className={styles.poorDataUnderstanding2} dir={"auto"}>
                              No visibility into spend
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
      </div>
      <div className={styles.iD} id={"before-after"}></div>
    </section>
  );
}

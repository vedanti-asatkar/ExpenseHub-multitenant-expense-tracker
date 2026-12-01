import styles from "./Pricing.module.css";
import { Image } from "../../../ui/Image";
import Link from "next/link";
import { Icon2 } from "../Icon2";
import { Icon3 } from "../Icon3";

export function Pricing() {
  return (
    <section className={styles.pricing}>
      <div className={styles.transparentPricingWithout}>
        <div className={styles.transparentPricingWithout2}>
          <div className={styles.top32} data-framecoded-motion={"rwe"}>
            <div className={styles.subscriptionPlans}>
              <div className={styles.default_31} data-border={"true"}>
                <div className={styles.subscriptionPlans2}>
                  <p className={styles.subscriptionPlans3} dir={"auto"}>
                    Simple plans for every team
                  </p>
                </div>
              </div>
            </div>
            <div className={styles.transparentPricingWithout3}>
              <h2 className={styles.h210} dir={"auto"}>
                Start free while you evaluate, upgrade when the organization grows.
              </h2>
            </div>
          </div>
          <div className={styles.monthly}>
            <div className={styles.monthly2} data-framecoded-motion={"r11q"}>
              <div className={styles.default_45}>
                <div className={styles.pricingToggle}>
                  <div className={styles.leftLine2} data-border={"true"}></div>
                  <div className={styles.rightLine2} data-border={"true"}></div>
                  <div className={styles.bottomLine2}></div>
                  <div className={styles.gradOverlay2}></div>
                  <div className={styles.monthly3}>
                    <p className={styles.monthly4} dir={"auto"} data-framecoded-state={"t5s9178"}>
                      Monthly
                    </p>
                  </div>
                  <div
                    className={styles.toggle}
                    data-border={"true"}
                    data-highlight={"true"}
                    tabIndex={0}
                    data-framecoded-trigger={"t5"}
                    aria-expanded={"false"}
                    role={"button"}
                    data-framecoded-state={"t5s9179"}
                  >
                    <div className={styles.circle} data-framecoded-state={"t5s9180"}></div>
                  </div>
                  <div className={styles.yearlyText}>
                    <div className={styles.yearly}>
                      <p className={styles.yearly2} dir={"auto"} data-framecoded-state={"t5s9183"}>
                        Yearly
                      </p>
                    </div>
                    <div className={styles.offerBadge} data-framecoded-state={"t5s9184"}>
                      <div className={styles.p20Off}>
                        <p
                          className={styles.p20Off2}
                          dir={"auto"}
                          data-framecoded-state={"t5s9186"}
                        >
                          20%off
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className={styles.bottom30}>
                  <div className={styles.top34} data-border={"true"}>
                    <div className={styles.top33}>
                      <div className={styles.starterPlan} data-border={"true"}>
                        <div className={styles.title4}>
                          <div className={styles.titleDescription3}>
                            <div className={styles.starterPlan2}>
                              <div className={styles.starterPlan3} dir={"auto"}>
                                Starter plan
                              </div>
                            </div>
                            <div className={styles.bestForIndividual}>
                              <p className={styles.bestForIndividual2} dir={"auto"}>
                                For small teams tracking shared spending
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className={styles.price}>
                          <div className={styles.p19} data-framecoded-state={"t5s9198"}>
                            <div className={styles.p192} data-framecoded-state={"t5s9199"}>
                              <span
                                className={styles.p193}
                                aria-hidden={"true"}
                                data-framecoded-state={"t5s9200"}
                              >
                                $19
                              </span>
                              <div className={styles.div483} data-framecoded-state={"t5s9201"}>
                                <span
                                  className={styles.numberFlowReact}
                                  data-framecoded-state={"t5s9202"}
                                ></span>
                              </div>
                            </div>
                          </div>
                          <div className={styles.month} data-framecoded-state={"t5s9203"}>
                            <p className={styles.month2} dir={"auto"}>
                              /month
                            </p>
                          </div>
                        </div>
                        <div className={styles.getStarted}>
                          <Link
                            href={"/sign-in"}
                            className={styles.dark7}
                            data-highlight={"true"}
                            data-reset={"button"}
                            tabIndex={0}
                            data-framecoded-trigger={"h1p890mi"}
                            data-framecoded-state={"h1p890misroot"}
                          >
                            <div className={styles.title5}>
                              <div className={styles.defaultTitle10}>
                                <p
                                  className={styles.getStarted2}
                                  dir={"auto"}
                                  data-framecoded-state={"h1p890mis0_0_0"}
                                >
                                  Get started
                                </p>
                              </div>
                              <div className={styles.hoverTitle3}>
                                <p className={styles.getStarted3} dir={"auto"}>
                                  Get started
                                </p>
                              </div>
                            </div>
                          </Link>
                        </div>
                        <div className={styles.list7}>
                          <Icon2 connectUpTo={"Up to 5 organization members"} />
                          <Icon2 connectUpTo={"Monthly spend summaries"} />
                          <Icon2 connectUpTo={"Basic AI insights"} />
                          <Icon2 connectUpTo={"Market updates & alerts"} />
                          <Icon2 connectUpTo={"Real-time price alerts"} />
                          <Icon2 connectUpTo={"Email support"} />
                        </div>
                      </div>
                      <div className={styles.proPlan} data-border={"true"}>
                        <div className={styles.title6}>
                          <div className={styles.titleDescription4}>
                            <div className={styles.proPlan2}>
                              <div className={styles.proPlan3} dir={"auto"}>
                                Pro plan
                              </div>
                            </div>
                            <div className={styles.bestForActive}>
                              <p className={styles.bestForActive2} dir={"auto"}>
                                For growing finance teams
                              </p>
                            </div>
                          </div>
                          <div className={styles.offerBadge2}>
                            <div className={styles.popular}>
                              <p className={styles.popular2} dir={"auto"}>
                                Popular
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className={styles.price2}>
                          <div className={styles.p39} data-framecoded-state={"t5s9270"}>
                            <div className={styles.p392} data-framecoded-state={"t5s9271"}>
                              <span
                                className={styles.p393}
                                aria-hidden={"true"}
                                data-framecoded-state={"t5s9272"}
                              >
                                $39
                              </span>
                              <div className={styles.div510} data-framecoded-state={"t5s9273"}>
                                <span
                                  className={styles.numberFlowReact2}
                                  data-framecoded-state={"t5s9274"}
                                ></span>
                              </div>
                            </div>
                          </div>
                          <div className={styles.month3} data-framecoded-state={"t5s9275"}>
                            <p className={styles.month4} dir={"auto"}>
                              /month
                            </p>
                          </div>
                        </div>
                        <div className={styles.getStarted4}>
                          <Link
                            href={"/sign-in"}
                            className={styles.default_38}
                            data-highlight={"true"}
                            data-reset={"button"}
                            tabIndex={0}
                            data-framecoded-trigger={"h1oy9exj"}
                            data-framecoded-state={"h1oy9exjsroot"}
                          >
                            <div className={styles.title7}>
                              <div className={styles.defaultTitle11}>
                                <p
                                  className={styles.getStarted5}
                                  dir={"auto"}
                                  data-framecoded-state={"h1oy9exjs0_0_0"}
                                >
                                  Get started
                                </p>
                              </div>
                              <div className={styles.hoverTitle4}>
                                <p className={styles.getStarted6} dir={"auto"}>
                                  Get started
                                </p>
                              </div>
                            </div>
                          </Link>
                        </div>
                        <div className={styles.list8}>
                          <Icon3 unlimitedAccountConnections={"Unlimited account connections"} />
                          <Icon3 unlimitedAccountConnections={"Advanced reporting and exports"} />
                          <Icon3 unlimitedAccountConnections={"Audit trail for admins"} />
                          <Icon3 unlimitedAccountConnections={"Smart alerts & automation"} />
                          <Icon3 unlimitedAccountConnections={"Historical performance analytics"} />
                          <Icon3 unlimitedAccountConnections={"Priority support"} />
                        </div>
                      </div>
                    </div>
                    <div className={styles.bottom28}>
                      <div className={styles.p7DayFree}>
                        <p className={styles.p7DayFree2} dir={"auto"}>
                          14-day trial, no card required
                        </p>
                      </div>
                      <div className={styles.dot}></div>
                      <div className={styles.noCreditCard}>
                        <p className={styles.noCreditCard2} dir={"auto"}>
                          No credit card required
                        </p>
                      </div>
                      <div className={styles.dot2}></div>
                      <div className={styles.cancelAnytime}>
                        <p className={styles.cancelAnytime2} dir={"auto"}>
                          Cancel anytime
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className={styles.bottom29} data-border={"true"}>
                    <div className={styles.enterprisePlan}>
                      <div className={styles.left7}>
                        <div className={styles.enterprisePlan2}>
                          <div className={styles.enterprisePlan3} dir={"auto"}>
                            Enterprise plan
                          </div>
                        </div>
                        <div className={styles.needCustomSolution}>
                          <p className={styles.needCustomSolution2} dir={"auto"}>
                            Need a custom solution for your organization? Talk with our team to
                            design a plan for your needs.
                          </p>
                        </div>
                      </div>
                      <div className={styles.right11}>
                        <div className={styles.contactSales}>
                          <Link
                            href={"/sign-in"}
                            className={styles.dark8}
                            data-highlight={"true"}
                            data-reset={"button"}
                            tabIndex={0}
                            data-framecoded-trigger={"h1oo9t8k"}
                            data-framecoded-state={"h1oo9t8ksroot"}
                          >
                            <div className={styles.title8}>
                              <div className={styles.defaultTitle12}>
                                <p
                                  className={styles.contactSales2}
                                  dir={"auto"}
                                  data-framecoded-state={"h1oo9t8ks0_0_0"}
                                >
                                  Sign in
                                </p>
                              </div>
                              <div className={styles.hoverTitle5}>
                                <p className={styles.contactSales3} dir={"auto"}>
                                  Sign in
                                </p>
                              </div>
                            </div>
                          </Link>
                        </div>
                      </div>
                    </div>
                    <div className={styles.decorationImage9}>
                      <div className={styles.decorationImage10}>
                        <Image
                          className={styles.decorationImage11}
                          src={"/assets/KbVFR1CeRk5msFRW70lzRZLV8I-f76bf11f6f.png"}
                          alt={"Decoration Image"}
                          width={897}
                          height={355}
                          srcSet={
                            "/assets/KbVFR1CeRk5msFRW70lzRZLV8I-9eb97234ed.png 512w,/assets/KbVFR1CeRk5msFRW70lzRZLV8I-f76bf11f6f.png 897w"
                          }
                          sizes={
                            "(min-width: 1200px) 454.8169px, (min-width: 810px) and (max-width: 1199.98px) 454.8169px, (max-width: 809.98px) 379.0141px"
                          }
                        />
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

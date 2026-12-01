# Alarms always exist (an alarm in OK state costs nothing); only the action list
# depends on whether someone can actually be notified. With alert_email unset
# this is an empty list, which is a valid alarm_actions value.
locals {
  alarm_actions = var.alert_email != "" ? [aws_sns_topic.alerts[0].arn] : []
}

# Log group the app container/agent writes to (awslogs driver or the CloudWatch
# agent). 14 days is enough to debug a deploy without paying for retention.
resource "aws_cloudwatch_log_group" "app" {
  name              = "/${var.project}/app"
  retention_in_days = 14

  tags = {
    Name = "${var.project}-app-logs"
  }
}

# Notification endpoint for the alarms. Created only when alert_email is set,
# because an SNS topic with no confirmed subscriber is just clutter.
resource "aws_sns_topic" "alerts" {
  count = var.alert_email != "" ? 1 : 0

  name = "${var.project}-alerts"

  tags = {
    Name = "${var.project}-alerts"
  }
}

# Email subscription. AWS sends a confirmation link — alarms stay silent until
# it is clicked, which the README calls out.
resource "aws_sns_topic_subscription" "alerts_email" {
  count = var.alert_email != "" ? 1 : 0

  topic_arn = aws_sns_topic.alerts[0].arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# CPU above 80% averaged over 10 minutes (2 x 5-minute periods) means the host
# is genuinely saturated, not just handling a burst.
resource "aws_cloudwatch_metric_alarm" "app_cpu_high" {
  alarm_name          = "${var.project}-app-cpu-high"
  alarm_description   = "App host CPUUtilization above 80% for 10 minutes."
  namespace           = "AWS/EC2"
  metric_name         = "CPUUtilization"
  dimensions          = { InstanceId = aws_instance.app.id }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions

  tags = {
    Name = "${var.project}-app-cpu-high"
  }
}

# Any failing EC2 status check for 5 minutes: this is the "instance is broken"
# alarm (host or hypervisor failure), not a load signal.
resource "aws_cloudwatch_metric_alarm" "app_status_check" {
  alarm_name          = "${var.project}-app-status-check"
  alarm_description   = "EC2 StatusCheckFailed >= 1 for 5 minutes."
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed"
  dimensions          = { InstanceId = aws_instance.app.id }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions

  tags = {
    Name = "${var.project}-app-status-check"
  }
}

# Monthly cost cap for the whole project. The filter is tag-based, so it only
# sees resources carrying Project=<project> — which is every resource in this
# module thanks to the provider's default_tags.
resource "aws_budgets_budget" "monthly" {
  count = var.budget_email != "" ? 1 : 0

  name         = "${var.project}-monthly"
  budget_type  = "COST"
  limit_amount = "15"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # AWS Budgets encodes a tag filter as "user:<tag-key>$<tag-value>", hence the
  # join() — HCL would otherwise treat the "$" as part of an interpolation.
  cost_filter {
    name   = "TagKeyValue"
    values = [join("$", ["user:Project", var.project])]
  }

  # 50% is the "you are halfway to the cap" nudge; 90/100 ACTUAL catch real
  # spend, and 100 FORECASTED catches a month that is about to overrun.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 50
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 90
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_email]
  }
}
